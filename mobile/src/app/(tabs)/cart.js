import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { errorMessage } from '@brightnest/shared';
import { useCart, useSession } from '../../lib/hooks';
import { formatPrice } from '../../lib/format';
import { Screen, Text, Button, Card, Loading, ErrorState, EmptyState, Stepper, ProductImage, Field, Notice, Row, C } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { CartSummary } from '../../components/CartSummary';

export default function Cart() {
  const router = useRouter();
  const toast = useToast();
  const cart = useCart();
  const { isSignedIn } = useSession();
  const [code, setCode] = useState('');
  const [couponError, setCouponError] = useState(null);

  if (cart.isLoading) return <Loading />;
  if (cart.error && !cart.items.length) return <ErrorState message={errorMessage(cart.error)} onRetry={cart.refetch} />;
  if (!cart.items.length) {
    return (
      <Screen testID="cart-screen">
        <EmptyState icon="bag-outline" title="Your cart is empty" description="Reusable cloths, sponges and refills — all priced by the store, no surprises." action={<Button title="Browse products" onPress={() => router.push('/shop')} />} />
      </Screen>
    );
  }

  const q = cart.quote;
  const run = async (p) => {
    try {
      await p;
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Screen testID="cart-screen">
      {q?.hasIssues && <Notice tone="warning">Some items are unavailable or low on stock. Update them to continue.</Notice>}
      {cart.items.map((it) => (
        <Card key={it.variantId} style={{ marginBottom: 10, flexDirection: 'row', gap: 12 }} testID={`cart-line-${it.variantId}`}>
          <View style={{ width: 76 }}>
            <ProductImage src={it.image} tone={it.tone} label={it.name} rounded={10} />
          </View>
          <View style={{ flex: 1 }}>
            <Pressable accessibilityRole="link" onPress={() => it.slug && router.push(`/product/${it.slug}`)}>
              <Text variant="strong" numberOfLines={2}>{it.name}</Text>
            </Pressable>
            <Text variant="muted">{it.variantLabel}</Text>
            {it.issue && <Text variant="error">{it.issue === 'unavailable' ? 'No longer available' : it.stock ? `Only ${it.stock} left` : 'Out of stock'}</Text>}
            <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
              <Stepper value={it.quantity} max={Math.max(1, Math.min(20, it.stock || 20))} onChange={(n) => run(cart.setQuantity(it.variantId, n))} label={`Quantity of ${it.name}`} />
              <Text variant="price">{formatPrice(it.price * it.quantity)}</Text>
            </Row>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${it.name}`} onPress={() => run(cart.remove(it.variantId))} hitSlop={8} style={{ position: 'absolute', top: 8, right: 8 }}>
            <Ionicons name="close" size={20} color={C.inkMuted} />
          </Pressable>
        </Card>
      ))}

      <Card style={{ marginTop: 6 }}>
        {cart.couponCode ? (
          <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <Text>Code <Text variant="strong">{cart.couponCode}</Text> applied</Text>
            <Button title="Remove" variant="ghost" size="sm" onPress={() => run(cart.removeCoupon())} />
          </Row>
        ) : (
          <Row style={{ alignItems: 'flex-start' }}>
            <Field style={{ flex: 1, marginBottom: 8 }} placeholder="Coupon code" autoCapitalize="characters" value={code} onChangeText={(t) => { setCode(t); setCouponError(null); }} error={couponError} testID="coupon-input" />
            <Button
              title="Apply"
              variant="secondary"
              loading={cart.applyingCoupon}
              disabled={!code.trim()}
              testID="coupon-apply"
              onPress={async () => {
                const err = await cart.applyCoupon(code.trim().toUpperCase());
                if (err) setCouponError(err);
                else {
                  setCode('');
                  toast.success('Coupon applied');
                }
              }}
            />
          </Row>
        )}
        <CartSummary quote={q} />
        <Button
          title={isSignedIn ? 'Checkout' : 'Sign in to check out'}
          style={{ marginTop: 14 }}
          disabled={!q || q.hasIssues}
          testID="checkout-button"
          onPress={() => router.push(isSignedIn ? '/checkout' : '/login?next=/checkout')}
        />
        {!isSignedIn && <Text variant="muted" style={{ textAlign: 'center', marginTop: 8 }}>Your cart is saved and moves to your account when you sign in.</Text>}
      </Card>
    </Screen>
  );
}
