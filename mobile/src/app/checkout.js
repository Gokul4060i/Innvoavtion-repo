import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { newCheckoutKey, errorMessage, ONLINE_METHODS } from '@brightnest/shared';
import { useGetAddressesQuery, useGetPublicSettingsQuery, usePlaceOrderMutation, useSaveAddressMutation } from '../lib/api';
import { useCart } from '../lib/hooks';
import { usePayment } from '../lib/usePayment';
import { formatPrice } from '../lib/format';
import { Screen, Text, Button, Card, Choice, Field, Loading, EmptyState, Notice } from '../components/ui';
import { CartSummary } from '../components/CartSummary';
import { RequireAuth } from '../components/RequireAuth';
import { useToast } from '../components/Toast';

function Checkout() {
  const router = useRouter();
  const toast = useToast();
  const settings = useGetPublicSettingsQuery();
  const addresses = useGetAddressesQuery();
  const [placeOrder, { isLoading: placing }] = usePlaceOrderMutation();
  const payment = usePayment();
  const [, lastSaved] = useSaveAddressMutation({ fixedCacheKey: 'address-form' });
  const [pickedAddress, setPickedAddress] = useState(null);
  const [shippingMethod, setShippingMethod] = useState('standard');
  const [pickedPayment, setPickedPayment] = useState(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState(null);
  // One key per checkout visit: a double tap or a retry after a network error can't create two orders.
  const [checkoutKey] = useState(newCheckoutKey);
  const pay = settings.data?.payment;
  // The shopper picks UPI / card / net banking / wallet (all Razorpay) or cash on delivery.
  const choice = pickedPayment ?? (pay ? (pay.onlineEnabled && pay.onlineMethods?.length ? pay.onlineMethods[0] : pay.codEnabled ? 'cod' : null) : null);
  const paymentMethod = choice ? (choice === 'cod' ? 'cod' : 'razorpay') : null;
  const cart = useCart({ shippingMethod, paymentMethod: paymentMethod || undefined });

  // The shopper's pick, else an address just added from checkout, else the default.
  const list = addresses.data || [];
  const exists = (id) => id && list.some((a) => a.id === id);
  // POST /addresses answers with the full list; the newest entry is the one just added.
  const justAdded = lastSaved.data && !lastSaved.originalArgs?.id ? [...lastSaved.data].sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt))[0]?.id : null;
  const addressId = [pickedAddress, justAdded, list.find((a) => a.isDefault)?.id, list[0]?.id].find(exists) || null;
  const setAddressId = setPickedAddress;
  const setPaymentMethod = setPickedPayment;

  if (cart.isLoading || addresses.isLoading || !settings.data) return <Loading label="Loading checkout" />;
  if (!cart.items.length) return <Screen><EmptyState icon="bag-outline" title="Your cart is empty" action={<Button title="Browse products" onPress={() => router.replace('/shop')} />} /></Screen>;

  const s = settings.data.shipping;
  const codAvailable = pay.codEnabled && cart.quote?.codAvailable !== false;
  const noPayment = !pay.onlineEnabled && !codAvailable;
  const blocked = !cart.quote || cart.quote.hasIssues;
  const setupOnline = !pay.onlineEnabled ? settings.data.setup?.onlinePayments : null;

  async function submit() {
    setError(null);
    if (!addressId) return setError('Add a delivery address first.');
    if (!paymentMethod) return setError('Choose a payment method.');
    try {
      const { order, payment: intent } = await placeOrder({ addressId, shippingMethod, paymentMethod, notes: notes.trim(), checkoutKey }).unwrap();
      if (intent) {
        const status = await payment.pay(order.id, intent, { method: choice });
        if (status === 'failed') toast.error('Payment not completed. You can pay from your order page.');
      }
      router.replace(`/order-confirmation/${order.id}`);
    } catch (e) {
      setError(errorMessage(e));
      cart.refetch();
    }
  }

  return (
    <Screen testID="checkout-screen">
      <Text variant="h3" style={{ marginBottom: 10 }}>Delivery address</Text>
      {addresses.data?.length ? (
        addresses.data.map((a) => (
          <Choice key={a.id} selected={addressId === a.id} onPress={() => setAddressId(a.id)} title={`${a.label || 'Address'}${a.isDefault ? ' · Default' : ''}`} description={`${a.name}, ${a.line1}, ${a.city} ${a.postalCode}`} testID={`address-${a.id}`} />
        ))
      ) : (
        <Notice tone="info">Add an address to continue.</Notice>
      )}
      <Button title="Add a new address" variant="outline" size="sm" icon="add" style={{ alignSelf: 'flex-start', marginBottom: 20 }} onPress={() => { setPickedAddress(null); router.push('/address-edit'); }} testID="checkout-add-address" />

      <Text variant="h3" style={{ marginBottom: 10 }}>Delivery speed</Text>
      <Choice selected={shippingMethod === 'standard'} onPress={() => setShippingMethod('standard')} title="Standard delivery" description="2–7 working days" aside={`Free over ${formatPrice(s.freeShippingThreshold)}`} testID="ship-standard" />
      <Choice selected={shippingMethod === 'express'} onPress={() => setShippingMethod('express')} title="Express delivery" description="1–3 working days in metro cities" aside={formatPrice(s.expressRate)} testID="ship-express" />

      <Text variant="h3" style={{ marginTop: 10, marginBottom: 10 }}>Payment</Text>
      {(pay.onlineEnabled ? pay.onlineMethods : setupOnline ? Object.keys(ONLINE_METHODS) : []).map((m) => (
        <Choice key={m} selected={choice === m} disabled={!pay.onlineEnabled} onPress={() => setPaymentMethod(m)} title={ONLINE_METHODS[m].label} description={ONLINE_METHODS[m].description} testID={`pay-${m}`} />
      ))}
      {pay.codEnabled && (
        <Choice selected={choice === 'cod'} onPress={() => setPaymentMethod('cod')} disabled={!codAvailable} title="Cash on delivery" description={codAvailable ? `${formatPrice(pay.codFee)} handling fee · orders up to ${formatPrice(pay.codMaxOrder)}` : `Not available for orders over ${formatPrice(pay.codMaxOrder)}`} testID="pay-cod" />
      )}
      {noPayment && <Notice tone="danger">No payment method is available for this order right now. Please contact us.</Notice>}
      {!!setupOnline && (
        <Notice tone="warning" testID="payments-setup-hint">
          {setupOnline === 'keys_missing' ? 'Online payments are off because Razorpay keys are not set on the server (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET). Use free test keys from the Razorpay dashboard.' : 'Online payments are switched off in Admin → Settings → Payments.'} Shown only outside production.
        </Notice>
      )}

      <Field label="Delivery notes (optional)" value={notes} onChangeText={setNotes} maxLength={300} multiline placeholder="Landmark, gate code…" style={{ marginTop: 8 }} />

      <Card>
        <Text variant="h3" style={{ marginBottom: 8 }}>Order summary</Text>
        {cart.items.map((it) => (
          <View key={it.variantId} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text variant="soft" style={{ flex: 1 }} numberOfLines={1}>{it.quantity} × {it.name}</Text>
            <Text>{formatPrice(it.price * it.quantity)}</Text>
          </View>
        ))}
        <View style={{ height: 8 }} />
        <CartSummary quote={cart.quote} />
        {!!error && <Notice tone="danger" testID="checkout-error">{error}</Notice>}
        <Button
          title={paymentMethod === 'razorpay' ? `Pay ${cart.quote ? formatPrice(cart.quote.total) : ''}` : 'Place order'}
          style={{ marginTop: 14 }}
          loading={placing || payment.busy}
          disabled={blocked || !addressId || noPayment || cart.isFetching}
          onPress={submit}
          testID="place-order"
        />
        <Text variant="muted" style={{ textAlign: 'center', marginTop: 8 }}>Prices, stock and totals are confirmed by the store when you place the order.</Text>
      </Card>
    </Screen>
  );
}

export default function CheckoutScreen() {
  return (
    <RequireAuth>
      <Checkout />
    </RequireAuth>
  );
}
