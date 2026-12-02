import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, ShoppingBag, Plus, MapPin } from 'lucide-react';
import { Button, Card, Field, Input, Textarea, RadioCard, Checkbox, EmptyState, ProductImage, Skeleton, Spinner } from '@/components/ui';
import { OrderSummary } from './CartPage';
import { useCart } from '@/features/cart/useCart';
import { usePlaceOrderMutation } from '@/features/orders/ordersApi';
import { useGetAddressesQuery, useSaveAddressMutation } from '@/features/customers/customersApi';
import { useGetPublicSettingsQuery } from '@/features/settings/settingsApi';
import { useRazorpayPayment } from '@/hooks/useRazorpayPayment';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { addressSchema } from '@/validations';
import { errorMessage, fieldErrors } from '@/services/api';
import { formatPrice } from '@/utils/format';
import { ONLINE_METHODS } from '@brightnest/shared';
import { track } from '@/services/analytics';

function Section({ step, title, children, action }) {
  return (
    <Card as="section" className="p-5 sm:p-6" aria-labelledby={`step-${step}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={`step-${step}`} className="display flex items-center gap-3 text-xl font-medium">          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold text-xs font-semibold text-on-gold">{step}</span>
          {title}
        </h2>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </Card>
  );
}

function NewAddressForm({ onSaved, onCancel, isFirst }) {
  const toast = useToast();
  const [save, { isLoading }] = useSaveAddressMutation();
  const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: zodResolver(addressSchema), defaultValues: { label: 'Home', isDefault: isFirst } });
  // Not a nested <form>: we're inside the checkout form.
  const submit = handleSubmit(async (v) => {
    try {
      const list = await save(v).unwrap();
      onSaved(list.find((a) => a.line1 === v.line1 && a.postalCode === v.postalCode)?.id || list.at(-1)?.id);
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => setError(k, { message: m }));
      toast.error('Could not save address', errorMessage(e));
    }
  });
  return (
    <div className="grid grid-cols-1 gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
      <Field label="Full name" error={errors.name?.message} required><Input autoComplete="name" {...register('name')} /></Field>
      <Field label="Phone" error={errors.phone?.message} required><Input type="tel" autoComplete="tel" {...register('phone')} /></Field>
      <Field label="Address line 1" error={errors.line1?.message} className="sm:col-span-2" required><Input autoComplete="address-line1" {...register('line1')} /></Field>
      <Field label="Address line 2" error={errors.line2?.message} className="sm:col-span-2"><Input autoComplete="address-line2" {...register('line2')} /></Field>
      <Field label="City" error={errors.city?.message} required><Input autoComplete="address-level2" {...register('city')} /></Field>
      <Field label="State" error={errors.state?.message} required><Input autoComplete="address-level1" {...register('state')} /></Field>
      <Field label="PIN code" error={errors.postalCode?.message} required><Input inputMode="numeric" maxLength={6} autoComplete="postal-code" {...register('postalCode')} /></Field>
      <Field label="Label" error={errors.label?.message} hint="e.g. Home, Office"><Input {...register('label')} /></Field>
      <Checkbox className="sm:col-span-2" label="Make this my default address" {...register('isDefault')} />
      <div className="flex gap-2 sm:col-span-2">
        <Button type="button" onClick={submit} loading={isLoading}>Save and use this address</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </div>
  );
}

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export default function CheckoutPage() {
  useDocumentTitle('Checkout');
  const navigate = useNavigate();
  const toast = useToast();
  const { data: addresses, isLoading: loadingAddresses } = useGetAddressesQuery();
  const { data: settings } = useGetPublicSettingsQuery();
  const [placeOrder, { isLoading: placing }] = usePlaceOrderMutation();
  const razorpay = useRazorpayPayment();
  const [addressId, setAddressId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [shippingMethod, setShippingMethod] = useState('standard');
  // 'upi' | 'card' | 'netbanking' | 'wallet' (all Razorpay) or 'cod'. The server only sees razorpay/cod.
  const [choice, setChoice] = useState(null);
  const paymentMethod = choice ? (choice === 'cod' ? 'cod' : 'razorpay') : null;
  const [notes, setNotes] = useState('');
  // One key per checkout attempt: a double-click or retry can never create two orders.
  const checkoutKey = useMemo(newKey, []);
  const cart = useCart({ shippingMethod, paymentMethod: paymentMethod || undefined });
  const pay = settings?.payment;

  useEffect(() => {
    if (addresses && !addressId) setAddressId(addresses.find((a) => a.isDefault)?.id || addresses[0]?.id || null);
  }, [addresses, addressId]);
  const started = cart.items.length > 0 && !cart.isLoading;
  useEffect(() => {
    if (started) track('begin_checkout', { value: cart.subtotal, items: cart.items });
    // Once per visit to the page.
  }, [started]);
  useEffect(() => {
    if (pay && !choice) setChoice(pay.onlineEnabled && pay.onlineMethods?.length ? pay.onlineMethods[0] : pay.codEnabled ? 'cod' : null);
  }, [pay, choice]);

  if (cart.isLoading || loadingAddresses || !settings) return <Spinner label="Loading checkout" />;
  if (!cart.items.length) {
    return (
      <div className="container-page py-16">
        <EmptyState icon={ShoppingBag} title="Your cart is empty" description="Add something to your cart before checking out." action={<Button to="/shop">Browse products</Button>} className="card" />
      </div>
    );
  }

  const noAddresses = !addresses?.length;
  // Outside production the server says why online payment is missing, so it isn't silently absent.
  const setupOnline = !pay.onlineEnabled ? settings.setup?.onlinePayments : null;
  const codAvailable = pay.codEnabled && cart.quote?.codAvailable !== false;
  const noPayment = !pay.onlineEnabled && !codAvailable;

  const submit = async (e) => {
    e.preventDefault();
    if (!addressId) return toast.error('Choose a delivery address');
    if (!paymentMethod) return toast.error('Choose a payment method');
    try {
      const { order, payment } = await placeOrder({ addressId, shippingMethod, paymentMethod, notes: notes.trim(), checkoutKey }).unwrap();
      if (payment) await razorpay.pay(order.id, payment, { method: choice });
      navigate(`/order-confirmation/${order.id}`, { replace: true });
    } catch (err) {
      toast.error('Could not place your order', errorMessage(err));
      cart.refetch();
    }
  };

  return (
    <div className="container-page py-8 sm:py-12">
      <h1 className="display text-3xl font-medium sm:text-4xl">Checkout</h1>

      <form onSubmit={submit} noValidate className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Section step={1} title="Delivery address" action={!noAddresses && !adding && <Button type="button" size="sm" variant="ghost" icon={Plus} onClick={() => setAdding(true)}>New address</Button>}>
            {!noAddresses && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Saved addresses">
                {addresses.map((a) => (
                  <RadioCard key={a.id} name="address" checked={addressId === a.id} onChange={() => setAddressId(a.id)} label={`${a.label || 'Address'}${a.isDefault ? ' · Default' : ''}`} description={`${a.name}, ${a.line1}, ${a.city} ${a.postalCode}`} />
                ))}
              </div>
            )}
            {(noAddresses || adding) && (
              <div className={noAddresses ? '' : 'mt-4'}>
                {noAddresses && <p className="mb-3 flex items-center gap-2 text-sm text-ink-soft"><MapPin className="h-4 w-4" /> Add where you'd like this delivered.</p>}
                <NewAddressForm isFirst={noAddresses} onCancel={noAddresses ? null : () => setAdding(false)} onSaved={(id) => { setAddressId(id); setAdding(false); }} />
              </div>
            )}
          </Section>

          <Section step={2} title="Delivery method">
            <div className="grid gap-2">
              <RadioCard name="shipping" value="standard" checked={shippingMethod === 'standard'} onChange={() => setShippingMethod('standard')} label="Standard delivery" description="2–7 working days" aside={`Free over ${formatPrice(settings.shipping.freeShippingThreshold)}`} />
              <RadioCard name="shipping" value="express" checked={shippingMethod === 'express'} onChange={() => setShippingMethod('express')} label="Express delivery" description="1–3 working days in metro cities" aside={formatPrice(settings.shipping.expressRate)} />
            </div>
          </Section>

          <Section step={3} title="Payment">
            <fieldset>
              <legend className="sr-only">Payment method</legend>
              <div className="grid gap-2">
                {(pay.onlineEnabled ? pay.onlineMethods : setupOnline ? Object.keys(ONLINE_METHODS) : []).map((m) => (
                  <RadioCard key={m} name="payment" value={m} checked={choice === m} disabled={!pay.onlineEnabled} onChange={() => setChoice(m)} label={ONLINE_METHODS[m].label} description={ONLINE_METHODS[m].description} />
                ))}
                {pay.codEnabled && (
                  <RadioCard
                    name="payment"
                    value="cod"
                    checked={choice === 'cod'}
                    disabled={!codAvailable}
                    onChange={() => setChoice('cod')}
                    label="Cash on delivery"
                    description={codAvailable ? `${formatPrice(pay.codFee)} handling fee · orders up to ${formatPrice(pay.codMaxOrder)}` : `Not available for orders over ${formatPrice(pay.codMaxOrder)}`}
                  />
                )}
              </div>
              {noPayment && <p role="alert" className="mt-3 text-sm text-danger-fg">No payment method is available for this order right now. Please contact us.</p>}
              {setupOnline && (
                <p role="note" className="mt-3 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning" data-testid="payments-setup-hint">
                  {setupOnline === 'keys_missing'
                    ? 'Online payments are off because Razorpay keys are not set on the server (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET). Use free test keys from the Razorpay dashboard.'
                    : 'Online payments are switched off in Admin → Settings → Payments.'}{' '}
                  This note only appears outside production.
                </p>
              )}
            </fieldset>
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-sunken px-4 py-3 text-sm text-ink-soft">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              Online payments open Razorpay's secure window. We never see or store your card or UPI details.
            </p>
          </Section>

          <Section step={4} title="Order notes">
            <Field label="Delivery instructions" hint="Optional — e.g. leave with security.">
              <Textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </Section>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">{cart.count} item{cart.count === 1 ? '' : 's'}</h2>
            <ul className="space-y-3">
              {cart.items.map((it) => (
                <li key={it.variantId} className="flex items-center gap-3 text-sm">
                  <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage src={it.image} tone={it.tone} label={it.name} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate">{it.name}</span><span className="text-xs text-ink-muted">{it.variantLabel} × {it.quantity}</span></span>
                  <span className="tabular-nums">{formatPrice(it.price * it.quantity)}</span>
                </li>
              ))}
            </ul>
          </Card>
          {paymentMethod ? (
            <OrderSummary shippingMethod={shippingMethod} paymentMethod={paymentMethod}>
              {({ quote, blocked }) => (
                <Button type="submit" size="lg" className="w-full" loading={placing || razorpay.busy} disabled={blocked || !addressId || adding || noPayment}>
                  {paymentMethod === 'razorpay' ? `Pay ${quote ? formatPrice(quote.total) : ''}` : 'Place order'}
                </Button>
              )}
            </OrderSummary>
          ) : (
            <Skeleton className="h-64 w-full" />
          )}
          <p className="text-center text-xs text-ink-muted">By placing an order you agree to our terms and returns policy.</p>
        </div>
      </form>
    </div>
  );
}
