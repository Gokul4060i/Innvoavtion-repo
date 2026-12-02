import { useEffect, useState } from 'react';
import { ORDER_GROUPS, TRACK_STEPS, PAYMENT_TEXT, RETURN_REASONS, trackStepIndex, canCancel, isReturnable, awaitingPayment as isAwaitingPayment } from '@brightnest/shared';
import { Link, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MapPin, Package, Plus, Pencil, Trash2, Undo2, Star, Truck, Check, Circle, XCircle, PackageX, CreditCard, KeyRound, FileText, Copy, ExternalLink } from 'lucide-react';
import {
  Button, Card, CardHeader, Field, Input, Select, Textarea, Checkbox, StatusBadge, EmptyState, ErrorState, SkeletonRows,
  Skeleton, Modal, ConfirmDialog, RatingInput, Rating, ProductImage, Breadcrumbs, RadioCard, QuantityStepper,
} from '@/components/ui';
import { useGetProfileQuery, useGetAccountSummaryQuery, useUpdateProfileMutation, useGetAddressesQuery, useSaveAddressMutation, useDeleteAddressMutation } from '@/features/customers/customersApi';
import { useGetMyOrdersQuery, useGetMyOrderQuery, useCancelMyOrderMutation, paymentMethodLabel } from '@/features/orders/ordersApi';
import { useGetMyReturnsQuery, useRequestReturnMutation } from '@/features/orders/returnsApi';
import { useGetMyReviewsQuery, useCreateReviewMutation } from '@/features/reviews/reviewsApi';
import { changePassword } from '@/features/auth/authSlice';
import { useRazorpayPayment } from '@/hooks/useRazorpayPayment';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { profileSchema, addressSchema, reviewSchema } from '@/validations';
import { fieldErrors } from '@/services/api';
import { formatPrice, formatDate, formatDateTime, cn } from '@/utils/format';

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(8, 'Use at least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
    confirm: z.string(),
  })
  .refine((d) => d.newPassword === d.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export function ChangePassword() {
  const dispatch = useDispatch();
  const toast = useToast();
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(passwordSchema) });
  const submit = handleSubmit(async ({ currentPassword, newPassword }) => {
    const res = await dispatch(changePassword({ currentPassword, newPassword }));
    if (res.error) {
      if (/current password/i.test(res.payload?.message)) setError('currentPassword', { message: res.payload.message });
      else toast.error('Could not change password', res.payload?.message);
      return;
    }
    reset();
    toast.success('Password changed', 'Other devices have been signed out.');
  });
  return (
    <Card>
      <CardHeader title="Password" description="Changing it signs you out on every other device." />
      <form noValidate onSubmit={submit} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
        <Field label="Current password" error={errors.currentPassword?.message}><Input type="password" autoComplete="current-password" {...register('currentPassword')} /></Field>
        <Field label="New password" error={errors.newPassword?.message}><Input type="password" autoComplete="new-password" {...register('newPassword')} /></Field>
        <Field label="Confirm new password" error={errors.confirm?.message}><Input type="password" autoComplete="new-password" {...register('confirm')} /></Field>
        <div className="sm:col-span-3"><Button type="submit" variant="outline" icon={KeyRound} loading={isSubmitting}>Change password</Button></div>
      </form>
    </Card>
  );
}

export function ProfilePage() {
  useDocumentTitle('My account');
  const toast = useToast();
  const { data: profile, isLoading, isError, error, refetch } = useGetProfileQuery();
  const { data: summary } = useGetAccountSummaryQuery();
  const [update, { isLoading: saving }] = useUpdateProfileMutation();
  const { register, handleSubmit, reset, setError, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(profileSchema) });
  useEffect(() => {
    if (profile) reset({ name: profile.name, phone: profile.phone, marketingOptIn: profile.marketingOptIn });
  }, [profile, reset]);

  if (isLoading) return <SkeletonRows rows={6} />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;

  const active = summary?.activeOrder;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          ['Orders', summary?.orders ?? '–', '/account/orders'],
          ['On the way', summary?.activeCount ?? '–', '/account/orders'],
          ['Saved addresses', summary?.addresses ?? '–', '/account/addresses'],
        ].map(([label, n, to]) => (
          <Link key={label} to={to} className="card p-5 transition hover:border-gold-300">
            <p className="text-sm text-ink-muted">{label}</p>
            <p className="mt-1 text-2xl font-semibold">{n}</p>
          </Link>
        ))}
      </div>

      {active && (
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-info-soft text-info"><Truck className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Order {active.number} is {active.status === 'pending' ? 'awaiting payment' : active.status}</p>
            <p className="text-xs text-ink-muted">Placed {formatDate(active.placedAt)} · {formatPrice(active.total)}</p>
          </div>
          <Button variant="outline" size="sm" to={`/account/orders/${active.id}`}>{active.status === 'pending' ? 'Complete payment' : 'Track order'}</Button>
        </Card>
      )}

      <Card>
        <CardHeader title="Profile details" description={`Member since ${formatDate(profile.createdAt)}`} />
        <form
          noValidate
          onSubmit={handleSubmit(async (v) => {
            try {
              await update(v).unwrap();
              toast.success('Profile updated');
              reset(v);
            } catch (e) {
              Object.entries(fieldErrors(e)).forEach(([k, m]) => setError(k, { message: m }));
            }
          })}
          className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2"
        >
          <Field label="Full name" error={errors.name?.message} required><Input {...register('name')} /></Field>
          <Field label="Email" hint="Contact us to change the email on your account."><Input value={profile.email} disabled readOnly /></Field>
          <Field label="Phone" error={errors.phone?.message}><Input type="tel" {...register('phone')} /></Field>
          <div className="flex items-end pb-2"><Checkbox label="Email me cleaning tips and offers" {...register('marketingOptIn')} /></div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={saving} disabled={!isDirty}>Save changes</Button>
            {isDirty && <Button variant="ghost" onClick={() => reset()}>Discard</Button>}
          </div>
        </form>
      </Card>
      <ChangePassword />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Addresses                                                           */
/* ------------------------------------------------------------------ */
function AddressForm({ open, onClose, address }) {
  const toast = useToast();
  const [save, { isLoading }] = useSaveAddressMutation();
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm({ resolver: zodResolver(addressSchema) });
  useEffect(() => {
    if (open) reset(address || { label: 'Home', name: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', isDefault: false });
  }, [open, address, reset]);
  const submit = handleSubmit(async (v) => {
    try {
      await save(v).unwrap();
      toast.success(address ? 'Address updated' : 'Address added');
      onClose();
    } catch (e) {
      const fe = fieldErrors(e);
      Object.entries(fe).forEach(([k, m]) => setError(k, { message: m }));
      if (!Object.keys(fe).length) toast.error('Could not save address', e?.data?.error?.message);
    }
  });
  return (
    <Modal open={open} onClose={onClose} title={address ? 'Edit address' : 'Add address'} size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Save address</Button></>}>
      <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Label" error={errors.label?.message} hint="e.g. Home, Office"><Input {...register('label')} /></Field>
        <Field label="Full name" error={errors.name?.message} required><Input {...register('name')} /></Field>
        <Field label="Phone" error={errors.phone?.message} required><Input type="tel" {...register('phone')} /></Field>
        <Field label="PIN code" error={errors.postalCode?.message} required><Input inputMode="numeric" maxLength={6} {...register('postalCode')} /></Field>
        <Field label="Address line 1" error={errors.line1?.message} className="sm:col-span-2" required><Input {...register('line1')} /></Field>
        <Field label="Address line 2" error={errors.line2?.message} className="sm:col-span-2"><Input {...register('line2')} /></Field>
        <Field label="City" error={errors.city?.message} required><Input {...register('city')} /></Field>
        <Field label="State" error={errors.state?.message} required><Input {...register('state')} /></Field>
        <Checkbox className="sm:col-span-2" label="Make this my default address" {...register('isDefault')} />
      </form>
    </Modal>
  );
}

export function AddressesPage() {
  useDocumentTitle('Addresses');
  const toast = useToast();
  const { data: addresses = [], isLoading, isError, error, refetch } = useGetAddressesQuery();
  const [remove, { isLoading: removing }] = useDeleteAddressMutation();
  const [save] = useSaveAddressMutation();
  const form = useDisclosure();
  const confirm = useDisclosure();

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <h2 className="display text-2xl font-medium">Saved addresses</h2>
        <Button icon={Plus} size="sm" onClick={() => form.open(null)} disabled={addresses.length >= 10}>Add address</Button>
      </div>
      {isLoading ? <SkeletonRows rows={3} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : addresses.length === 0 ? (
        <EmptyState icon={MapPin} title="No saved addresses" description="Add one to speed up checkout." action={<Button onClick={() => form.open(null)}>Add address</Button>} className="card" />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.id} className={cn('card flex flex-col p-5', a.isDefault && 'ring-1 ring-gold-300')}>
              <div className="flex items-center gap-2">
                <p className="font-medium">{a.label || 'Address'}</p>
                {a.isDefault && <span className="rounded-full bg-gold-50 px-2 py-0.5 text-xs font-medium text-gold-700">Default</span>}
              </div>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">{a.name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}{a.phone && <><br />{a.phone}</>}</p>
              <div className="mt-4 flex flex-wrap gap-1">
                <Button variant="ghost" size="sm" icon={Pencil} onClick={() => form.open(a)}>Edit</Button>
                {!a.isDefault && <Button variant="ghost" size="sm" onClick={() => toast.run(save({ ...a, isDefault: true }), 'Default address updated')}>Set as default</Button>}
                <Button variant="danger-ghost" size="sm" icon={Trash2} onClick={() => confirm.open(a)}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <AddressForm open={form.isOpen} onClose={form.close} address={form.data} />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={removing}
        title="Remove this address?"
        description={confirm.data ? `${confirm.data.line1}, ${confirm.data.city} will be removed. Past orders keep their delivery address.` : ''}
        confirmLabel="Remove"
        onConfirm={async () => {
          if (await toast.run(remove({ id: confirm.data.id }), 'Address removed')) confirm.close();
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

export function OrdersPage() {
  useDocumentTitle('My orders');
  const { data, isLoading, isError, error, refetch } = useGetMyOrdersQuery();
  const orders = data?.items || [];
  const [filter, setFilter] = useState('all');
  const list = orders.filter(ORDER_GROUPS[filter]);
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-2xl font-medium">Order history</h2>
        <div className="flex gap-1 rounded-lg bg-sunken p-1 text-sm" role="group" aria-label="Filter orders">
          {Object.keys(ORDER_GROUPS).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn('rounded-md px-3 py-1 capitalize', filter === f ? 'bg-gold font-medium text-on-gold' : 'text-ink-muted hover:text-ink')}>{f}</button>
          ))}
        </div>
      </div>
      {isLoading ? <SkeletonRows rows={4} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : list.length === 0 ? (
        <EmptyState icon={Package} title={orders.length ? 'No orders in this view' : 'No orders yet'} description={orders.length ? 'Try another filter.' : 'When you place an order it will appear here.'} action={!orders.length && <Button to="/shop">Start shopping</Button>} className="card" />
      ) : (
        <ul className="space-y-3">
          {list.map((o) => (
            <li key={o.id}>
              <Link to={`/account/orders/${o.id}`} className="card flex flex-col gap-4 p-4 transition hover:border-gold-300 sm:flex-row sm:items-center">
                <div className="flex -space-x-3">
                  {o.items.slice(0, 3).map((it) => (
                    <span key={it.variantId} className="h-12 w-12 overflow-hidden rounded-lg ring-2 ring-surface"><ProductImage src={it.image} tone={it.tone} label={it.name} /></span>
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{o.number} <span className="font-normal text-ink-muted">· {o.items.reduce((n, i) => n + i.quantity, 0)} items</span></p>
                  <p className="text-xs text-ink-muted">Placed {formatDate(o.placedAt)}</p>
                </div>
                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  {o.status === 'pending' ? <StatusBadge status="pending" /> : <StatusBadge status={o.status} />}
                  <span className="text-sm font-medium tabular-nums">{formatPrice(o.total)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}


function TrackingSteps({ order }) {
  if (order.status === 'cancelled') return <p className="flex items-center gap-2 text-sm text-ink-soft"><XCircle className="h-5 w-5 text-ink-muted" /> This order was cancelled{order.cancelReason ? ` — ${order.cancelReason}` : ''}.</p>;
  const idx = trackStepIndex(order);
  return (
    <ol className="grid grid-cols-5 gap-1" aria-label="Order progress">
      {TRACK_STEPS.map((s, i) => {
        const done = i <= idx;
        return (
          <li key={s.status} className="flex flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={cn('h-0.5 flex-1', i === 0 ? 'opacity-0' : done ? 'bg-gold-500' : 'bg-line')} />
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', done ? 'bg-gold text-on-gold shadow-[var(--shadow-gold)]' : 'bg-sunken text-ink-muted ring-1 ring-inset ring-line')}>
                {done ? <Check className="h-4 w-4" /> : <Circle className="h-2 w-2" />}
              </span>
              <span className={cn('h-0.5 flex-1', i === TRACK_STEPS.length - 1 ? 'opacity-0' : i < idx ? 'bg-gold-500' : 'bg-line')} />
            </div>
            <span className={cn('mt-2 text-[11px] sm:text-xs', done ? 'font-medium text-ink' : 'text-ink-muted')} aria-current={i === idx ? 'step' : undefined}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}


function TrackingInfo({ order: o }) {
  const toast = useToast();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
      <span>{o.courier} · <span className="font-mono text-xs">{o.trackingNumber}</span></span>
      <button
        type="button"
        className="inline-flex items-center gap-1 text-xs text-gold-600 hover:underline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(o.trackingNumber);
            toast.success('Tracking number copied');
          } catch {
            toast.error('Copy failed', 'Select the number and copy it manually.');
          }
        }}
      >
        <Copy className="h-3.5 w-3.5" /> Copy
      </button>
      {o.trackingUrl && <Button size="sm" variant="secondary" icon={ExternalLink} href={o.trackingUrl} target="_blank" rel="noopener noreferrer">Track shipment</Button>}
    </div>
  );
}

export function OrderDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data: o, isLoading, isError, error, refetch } = useGetMyOrderQuery({ id });
  const [cancel, { isLoading: cancelling }] = useCancelMyOrderMutation();
  const razorpay = useRazorpayPayment();
  const confirm = useDisclosure();
  const returnDialog = useDisclosure();
  useDocumentTitle(o ? `Order ${o.number}` : 'Order');

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError) return error?.status === 404 ? <EmptyState icon={PackageX} title="Order not found" action={<Button to="/account/orders">Back to orders</Button>} className="card" /> : <ErrorState error={error} onRetry={refetch} />;

  const a = o.shippingAddress;
  const awaitingPayment = isAwaitingPayment(o);
  const returnable = isReturnable(o);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: 'Orders', to: '/account/orders' }, { label: o.number }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="display text-2xl font-medium">Order {o.number}</h2>
          <p className="text-sm text-ink-muted">Placed {formatDateTime(o.placedAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {awaitingPayment && <Button size="sm" icon={CreditCard} loading={razorpay.busy} onClick={async () => { await razorpay.pay(o.id); refetch(); }}>Pay {formatPrice(o.total)}</Button>}
          {canCancel(o) && <Button variant="outline" size="sm" onClick={() => confirm.open()}>Cancel order</Button>}
          {returnable && <Button variant="outline" size="sm" icon={Undo2} onClick={() => returnDialog.open()}>Request a return</Button>}
          {o.status !== 'pending' && <Button variant="ghost" size="sm" icon={FileText} to={`/account/orders/${o.id}/invoice`}>Invoice</Button>}
        </div>
      </div>

      {awaitingPayment && o.reservationExpiresAt && (
        <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">Complete payment by {formatDateTime(o.reservationExpiresAt)} to keep this order. After that it is cancelled automatically and nothing is charged.</p>
      )}

      <Card className="p-5 sm:p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <StatusBadge status={o.status} />
          {o.trackingNumber && <TrackingInfo order={o} />}
        </div>
        <TrackingSteps order={o} />
        <ol className="mt-8 space-y-3 border-l border-line pl-5">
          {[...o.timeline].reverse().map((e, i) => (
            <li key={i} className="relative text-sm">
              <span className={cn('absolute -left-[25px] top-1.5 h-2 w-2 rounded-full', i === 0 ? 'bg-gold-500' : 'bg-line-strong')} />
              <p className={i === 0 ? 'font-medium' : 'text-ink-soft'}>{e.label}</p>
              <p className="text-xs text-ink-muted">{formatDateTime(e.at)}</p>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_300px]">
        <Card>
          <CardHeader title="Items" />
          <ul className="divide-y divide-line">
            {o.items.map((it) => (
              <li key={it.variantId} className="flex items-center gap-4 p-4">
                <span className="h-14 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={it.image} tone={it.tone} label={it.name} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{it.name}</p>
                  <p className="text-xs text-ink-muted">{it.variantLabel} · Qty {it.quantity}{it.returnedQuantity ? ` · ${it.returnedQuantity} returned` : ''}</p>
                </div>
                <p className="text-sm tabular-nums">{formatPrice(it.price * it.quantity)}</p>
              </li>
            ))}
          </ul>
          <dl className="space-y-2 border-t border-line p-4 text-sm">
            <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd>{formatPrice(o.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Shipping</dt><dd>{o.shipping ? formatPrice(o.shipping) : 'Free'}</dd></div>
            {o.codFee > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Cash on delivery fee</dt><dd>{formatPrice(o.codFee)}</dd></div>}
            {o.discount > 0 && <div className="flex justify-between text-success-fg"><dt>Discount {o.couponCode && `(${o.couponCode})`}</dt><dd>−{formatPrice(o.discount)}</dd></div>}
            {o.tax > 0 && !o.taxInclusive && <div className="flex justify-between"><dt className="text-ink-soft">{o.taxLabel}</dt><dd>{formatPrice(o.tax)}</dd></div>}
            <div className="flex justify-between pt-1 font-semibold"><dt>Total</dt><dd>{formatPrice(o.total)}</dd></div>
            {o.tax > 0 && o.taxInclusive && <p className="text-right text-xs text-ink-muted">Includes {formatPrice(o.tax)} {o.taxLabel}</p>}
            {o.refundedAmount > 0 && <div className="flex justify-between text-ink-soft"><dt>Refunded</dt><dd>{formatPrice(o.refundedAmount)}</dd></div>}
          </dl>
        </Card>
        <div className="space-y-5">
          <Card className="p-5 text-sm">
            <p className="font-medium">Delivery address</p>
            <p className="mt-2 leading-relaxed text-ink-soft">{a.name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}</p>
          </Card>
          <Card className="p-5 text-sm">
            <p className="font-medium">Payment</p>
            <p className="mt-2 text-ink-soft">{paymentMethodLabel(o.paymentMethod)}</p>
            <p className="mt-1 text-ink-soft">{PAYMENT_TEXT[o.paymentStatus] || o.paymentStatus}</p>
          </Card>
          <Button variant="outline" className="w-full" to="/contact">Need help with this order?</Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={cancelling}
        title={`Cancel order ${o.number}?`}
        description={o.paymentStatus === 'paid' ? `We'll refund ${formatPrice(o.total)} to your original payment method (5–7 working days).` : 'Nothing has been charged, so there is nothing to refund.'}
        confirmLabel="Cancel order"
        onConfirm={async () => {
          if (await toast.run(cancel({ id: o.id }), 'Order cancelled')) confirm.close();
        }}
      />
      <ReturnRequestModal open={returnDialog.isOpen} onClose={returnDialog.close} order={o} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Returns                                                             */
/* ------------------------------------------------------------------ */
const REASONS = RETURN_REASONS;

function ReturnRequestModal({ open, onClose, order, orders = [] }) {
  const toast = useToast();
  const [request, { isLoading }] = useRequestReturnMutation();
  const [orderId, setOrderId] = useState(order?.id || '');
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState('refund');
  const [details, setDetails] = useState('');
  const [errors, setErrors] = useState({});
  const current = order || orders.find((o) => o.id === orderId);

  useEffect(() => {
    if (!open) return;
    setOrderId(order?.id || orders[0]?.id || '');
    setQty({});
    setReason('');
    setResolution('refund');
    setDetails('');
    setErrors({});
  }, [open]);  

  const submit = async () => {
    const items = Object.entries(qty).filter(([, n]) => n > 0).map(([variantId, quantity]) => ({ variantId, quantity }));
    const errs = {};
    if (!items.length) errs.items = 'Choose at least one item';
    if (!reason) errs.reason = 'Choose a reason';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const ok = await toast.run(request({ orderId: current.id, items, reason, resolution, details }), 'Return requested', "We'll review it within one working day.");
    if (ok) onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Request a return" description="Unused items, within the return window after delivery." size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading} disabled={!current}>Submit request</Button></>}>
      {!current ? (
        <EmptyState title="No eligible orders" description="Only delivered orders can be returned." />
      ) : (
        <div className="space-y-5">
          {!order && (
            <Field label="Order">
              <Select value={orderId} onChange={(e) => { setOrderId(e.target.value); setQty({}); }} options={orders.map((o) => ({ value: o.id, label: `${o.number} — ${formatDate(o.placedAt)}` }))} />
            </Field>
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Items to return</legend>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {current.items.map((it) => {
                const max = it.quantity - (it.returnedQuantity || 0);
                return (
                  <li key={it.variantId} className="flex items-center gap-3 p-3">
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={it.image} tone={it.tone} label="" /></span>
                    <span className="min-w-0 flex-1 text-sm"><span className="block truncate">{it.name}</span><span className="text-xs text-ink-muted">{it.variantLabel} · bought {it.quantity}</span></span>
                    {max > 0 ? <QuantityStepper size="sm" min={0} max={max} value={qty[it.variantId] || 0} onChange={(n) => setQty((q) => ({ ...q, [it.variantId]: n }))} label={`Return quantity for ${it.name}`} /> : <span className="text-xs text-ink-muted">Returned</span>}
                  </li>
                );
              })}
            </ul>
            {errors.items && <p role="alert" className="mt-1.5 text-xs text-danger-fg">{errors.items}</p>}
          </fieldset>
          <Field label="Reason" error={errors.reason} required>
            <Select placeholder="Choose a reason" value={reason} onChange={(e) => setReason(e.target.value)} options={REASONS.map((r) => ({ value: r, label: r }))} />
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">What would you like?</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <RadioCard name="resolution" value="refund" checked={resolution === 'refund'} onChange={() => setResolution('refund')} label="Refund" description="To the original payment method" />
              <RadioCard name="resolution" value="replacement" checked={resolution === 'replacement'} onChange={() => setResolution('replacement')} label="Replacement" description="Same item, shipped free" />
            </div>
          </fieldset>
          <Field label="Anything else?" hint="For damaged items, describe what happened — our team may ask for a photo by email.">
            <Textarea rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  );
}

export function ReturnsPage() {
  useDocumentTitle('Returns');
  const { data: returns = [], isLoading, isError, error, refetch } = useGetMyReturnsQuery();
  const { data } = useGetMyOrdersQuery({ status: 'delivered' });
  const dialog = useDisclosure();
  const eligible = (data?.items || []).filter((o) => o.items.some((i) => i.quantity > (i.returnedQuantity || 0)));
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-2xl font-medium">Returns</h2>
        <Button size="sm" icon={Undo2} onClick={() => dialog.open()} disabled={!eligible.length}>Start a return</Button>
      </div>
      {isLoading ? <SkeletonRows rows={3} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : returns.length === 0 ? (
        <EmptyState icon={Undo2} title="No returns" description="Returns you request will be tracked here." className="card" />
      ) : (
        <ul className="space-y-3">
          {returns.map((r) => (
            <li key={r.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage tone={r.items[0].tone} label={r.items[0].name} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{r.number} · {r.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</p>
                <p className="text-xs text-ink-muted">Order <Link to={`/account/orders/${r.orderId}`} className="underline">{r.orderNumber}</Link> · {r.reason} · {r.resolution}{r.status === 'refunded' ? ` · ${formatPrice(r.refundAmount)} refunded` : ''}</p>
              </div>
              <div className="flex items-center gap-3"><StatusBadge status={r.status} /><span className="text-xs text-ink-muted">{formatDate(r.createdAt)}</span></div>
            </li>
          ))}
        </ul>
      )}
      <ReturnRequestModal open={dialog.isOpen} onClose={dialog.close} orders={eligible} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reviews                                                             */
/* ------------------------------------------------------------------ */
function ReviewModal({ open, onClose, product }) {
  const toast = useToast();
  const [create, { isLoading }] = useCreateReviewMutation();
  const { register, control, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(reviewSchema), defaultValues: { rating: 0, title: '', body: '' } });
  useEffect(() => {
    if (open) reset({ rating: 0, title: '', body: '' });
  }, [open, reset]);
  const submit = handleSubmit(async (v) => {
    if (await toast.run(create({ productId: product.productId, ...v }), 'Review submitted', 'Visible once approved by our team.')) onClose();
  });
  return (
    <Modal open={open} onClose={onClose} title={`Review ${product?.name || ''}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Submit</Button></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Rating" error={errors.rating?.message} required>
          <Controller control={control} name="rating" render={({ field }) => <RatingInput value={field.value} onChange={field.onChange} />} />
        </Field>
        <Field label="Title" error={errors.title?.message} required><Input {...register('title')} /></Field>
        <Field label="Review" error={errors.body?.message} required><Textarea {...register('body')} /></Field>
      </form>
    </Modal>
  );
}

export function MyReviewsPage() {
  useDocumentTitle('My reviews');
  const { data, isLoading, isError, error, refetch } = useGetMyReviewsQuery();
  const dialog = useDisclosure();
  if (isLoading) return <SkeletonRows rows={4} />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <div className="space-y-8">
      {data.pending.length > 0 && (
        <section>
          <h2 className="mb-4 display text-2xl font-medium">Waiting for your review</h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {data.pending.map((p) => (
              <li key={p.productId} className="card flex items-center gap-3 p-3">
                <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage tone={p.tone} label={p.name} /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-ink-muted">From {p.orderNumber}</p></div>
                <Button size="sm" variant="secondary" icon={Star} onClick={() => dialog.open(p)}>Review</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className="mb-4 display text-2xl font-medium">Your reviews</h2>
        {data.reviews.length === 0 ? (
          <EmptyState icon={Star} title="No reviews yet" description="Once an order is delivered you can review what you bought." className="card" />
        ) : (
          <ul className="space-y-3">
            {data.reviews.map((r) => (
              <li key={r.id} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{r.productName}</p>
                  <StatusBadge status={r.status} />
                </div>
                <Rating value={r.rating} size="xs" className="mt-2" />
                <p className="mt-2 text-sm font-medium">{r.title}</p>
                <p className="mt-1 text-sm text-ink-soft">{r.body}</p>
                <p className="mt-2 text-xs text-ink-muted">{formatDate(r.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ReviewModal open={dialog.isOpen} onClose={dialog.close} product={dialog.data} />
    </div>
  );
}
