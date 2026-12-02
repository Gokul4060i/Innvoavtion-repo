import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { paymentMethodLabel, PAYMENT_TEXT, awaitingPayment } from '@brightnest/shared';
import { useGetMyOrderQuery } from '../../lib/api';
import { usePayment } from '../../lib/usePayment';
import { formatPrice, formatDateTime } from '../../lib/format';
import { Screen, Text, Button, Card, Loading, ErrorState, Notice, C } from '../../components/ui';
import { RequireAuth } from '../../components/RequireAuth';

function Confirmation() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { data: o, isLoading, isError, refetch } = useGetMyOrderQuery({ id });
  const payment = usePayment();
  if (isLoading) return <Loading />;
  if (isError) return <ErrorState onRetry={refetch} />;
  const unpaid = awaitingPayment(o);
  return (
    <Screen testID="confirmation-screen">
      <View style={{ alignItems: 'center', marginVertical: 20 }}>
        <Ionicons name={unpaid ? 'time-outline' : 'checkmark-circle'} size={64} color={unpaid ? C.warning : C.success} />
        <Text variant="display" style={{ textAlign: 'center', marginTop: 8 }} testID="confirmation-title">{unpaid ? 'Almost there' : 'Thank you!'}</Text>
        <Text variant="soft" style={{ textAlign: 'center', marginTop: 4 }}>Order <Text variant="strong" testID="order-number">{o.number}</Text> {unpaid ? 'is waiting for payment.' : 'is confirmed. A confirmation email is on its way.'}</Text>
      </View>
      {unpaid && (
        <>
          {o.reservationExpiresAt && <Notice tone="warning">Complete payment by {formatDateTime(o.reservationExpiresAt)} to keep this order. After that it is cancelled automatically and nothing is charged.</Notice>}
          {payment.error && <Notice tone="danger">{payment.error}</Notice>}
          <Button title={`Pay ${formatPrice(o.total)}`} loading={payment.busy} onPress={async () => { await payment.pay(o.id); refetch(); }} style={{ marginBottom: 12 }} />
        </>
      )}
      <Card>
        <Text variant="muted">Payment</Text>
        <Text>{paymentMethodLabel(o.paymentMethod)} · {PAYMENT_TEXT[o.paymentStatus] || o.paymentStatus}</Text>
        <Text variant="muted" style={{ marginTop: 10 }}>Total</Text>
        <Text variant="price">{formatPrice(o.total)}</Text>
        <Text variant="muted" style={{ marginTop: 10 }}>Delivering to</Text>
        <Text>{o.shippingAddress.name}, {o.shippingAddress.line1}, {o.shippingAddress.city} {o.shippingAddress.postalCode}</Text>
      </Card>
      <Button title="View order" style={{ marginTop: 16 }} onPress={() => router.replace(`/orders/${o.id}`)} testID="view-order" />
      <Button title="Continue shopping" variant="ghost" onPress={() => router.dismissTo('/')} />
    </Screen>
  );
}

export default function ConfirmationScreen() {
  return (
    <RequireAuth>
      <Confirmation />
    </RequireAuth>
  );
}
