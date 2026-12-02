import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Download, Printer, FileText, Ban, Mail, Phone, MapPin, ShieldOff, UserCheck, RotateCcw } from 'lucide-react';
import {
  PageHeader, DataTable, Button, StatusBadge, Card, CardHeader, Skeleton, ErrorState, Breadcrumbs, ConfirmDialog, Modal, Field, Input, Select,
  Textarea, Tabs, Avatar, DescriptionList, ProductImage, Rating, EmptyState, Badge,
} from '@/components/ui';
import {
  useGetOrdersQuery, useGetOrderQuery, useUpdateOrderStatusMutation, useCancelOrderMutation, useAddOrderNoteMutation, useAssignOrderMutation, useRetryRefundMutation,
  ORDER_STATUSES, PAYMENT_STATUSES, paymentMethodLabel,
} from '@/features/orders/ordersApi';
import { useGetReturnsQuery, useUpdateReturnMutation, useAssignReturnMutation, RETURN_NEXT } from '@/features/orders/returnsApi';
import { useGetCustomersQuery, useGetCustomerQuery, useSetCustomerStatusMutation } from '@/features/customers/customersApi';
import { useGetEmployeesQuery } from '@/features/employees/employeesApi';
import { useAuth } from '@/features/auth/permissions';
import { ordersCsvUrl } from '@/features/reports/reportsApi';
import { useCouriers } from '@/features/settings/settingsApi';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { formatPrice, formatDate, formatDateTime, timeAgo, titleCase } from '@/utils/format';

const statusOptions = (list) => list.map((s) => ({ value: s, label: titleCase(s) }));
const ACTION_LABEL = { processing: 'Confirm order', packed: 'Mark as packed', shipped: 'Mark as shipped', delivered: 'Mark as delivered' };
export const RETURN_ACTION = { approved: 'Approve', rejected: 'Reject', received: 'Mark received', refunded: 'Refund' };
const iso = (d) => d.toISOString().slice(0, 10);

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */
function OrdersTable() {
  const { can } = useAuth();
  const [params, setParams] = useState({ page: 1 });
  const orders = useGetOrdersQuery({ ...params, limit: 15 });
  return (
    <DataTable
      remote
      total={orders.data?.total || 0}
      onQueryChange={setParams}
      data={orders.data?.items || []}
      loading={orders.isLoading}
      error={orders.isError && orders.error}
      onRetry={orders.refetch}
      searchKeys={['number']}
      searchPlaceholder="Search order, name or email"
      filters={[
        { key: 'status', label: 'All statuses', options: statusOptions(ORDER_STATUSES) },
        { key: 'paymentStatus', label: 'All payments', options: statusOptions(PAYMENT_STATUSES) },
      ]}
      toolbar={can('reports.view') && <Button variant="outline" size="sm" icon={Download} href={ordersCsvUrl({ from: iso(new Date(Date.now() - 90 * 86400000)), to: iso(new Date()) })}>Export 90 days</Button>}
      pageSize={15}
      columns={[
        { key: 'number', header: 'Order', sortable: true, cell: (o) => <><Link to={`/admin/orders/${o.id}`} className="font-medium hover:text-gold-600">{o.number}</Link><p className="text-xs text-ink-muted">{formatDate(o.placedAt)}</p></> },
        { key: 'customerName', header: 'Customer', cell: (o) => <><p>{o.customerName}</p><p className="text-xs text-ink-muted">{o.customerEmail}</p></> },
        { key: 'items', header: 'Items', hideBelow: 'lg', align: 'right', cell: (o) => o.items.reduce((n, i) => n + i.quantity, 0) },
        { key: 'paymentStatus', header: 'Payment', hideBelow: 'md', cell: (o) => <div className="flex flex-col items-start gap-1"><StatusBadge status={o.paymentStatus} /><span className="text-xs text-ink-muted">{o.paymentMethod === 'cod' ? 'COD' : 'Online'}</span></div> },
        { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
        { key: 'total', header: 'Total', align: 'right', sortable: true, cell: (o) => <span className="tabular-nums">{formatPrice(o.total)}</span> },
      ]}
    />
  );
}

function ReturnsTable() {
  const toast = useToast();
  const { user } = useAuth();
  const [params, setParams] = useState({});
  const returns = useGetReturnsQuery(params);
  const [update] = useUpdateReturnMutation();
  const [assign] = useAssignReturnMutation();
  return (
    <DataTable
      data={returns.data?.items || []}
      loading={returns.isLoading}
      error={returns.isError && returns.error}
      onRetry={returns.refetch}
      searchKeys={['number', 'orderNumber', 'customerName']}
      filters={[{ key: 'status', label: 'All statuses', options: statusOptions(Object.keys(RETURN_NEXT)) }]}
      onFilteredChange={undefined}
      emptyTitle="No returns"
      columns={[
        { key: 'number', header: 'Return', cell: (r) => <><p className="font-medium">{r.number}</p><p className="text-xs text-ink-muted">{timeAgo(r.createdAt)}</p></> },
        { key: 'orderNumber', header: 'Order', cell: (r) => <Link to={`/admin/orders/${r.orderId}`} className="hover:text-gold-600">{r.orderNumber}</Link> },
        { key: 'item', header: 'Items & reason', hideBelow: 'md', cell: (r) => <><p>{r.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</p><p className="text-xs text-ink-muted">{r.reason} · wants {r.resolution}</p></> },
        { key: 'assigneeName', header: 'Owner', hideBelow: 'lg', cell: (r) => r.assigneeName || <Badge tone="warning">Unassigned</Badge> },
        { key: 'status', header: 'Status', cell: (r) => <><StatusBadge status={r.status} />{r.status === 'refunded' && <p className="mt-1 text-xs text-ink-muted">{formatPrice(r.refundAmount)}</p>}</> },
        {
          key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
          cell: (r) => RETURN_NEXT[r.status].length > 0 && (
            <div className="flex flex-wrap justify-end gap-1">
              {!r.assigneeId && <Button size="xs" variant="outline" onClick={() => toast.run(assign({ id: r.id, userId: user.id }), `${r.number} assigned to you`)}>Take</Button>}
              {RETURN_NEXT[r.status].map((s) => (
                <Button key={s} size="xs" variant={s === 'rejected' ? 'danger-ghost' : 'secondary'} onClick={() => toast.run(update({ id: r.id, status: s }), `Return ${r.number}: ${RETURN_ACTION[s].toLowerCase()}`, s === 'refunded' ? 'Refund started.' : s === 'received' ? 'Items returned to stock.' : undefined)}>
                  {RETURN_ACTION[s]}
                </Button>
              ))}
            </div>
          ),
        },
      ]}
      toolbar={<Select aria-label="Scope" className="w-40" value={params.scope || ''} onChange={(e) => setParams({ scope: e.target.value || undefined })} options={[{ value: '', label: 'All returns' }, { value: 'open', label: 'Open' }, { value: 'mine', label: 'Assigned to me' }, { value: 'unassigned', label: 'Unassigned' }]} />}
    />
  );
}

export function OrdersPage() {
  useDocumentTitle('Orders');
  const { can } = useAuth();
  const [tab, setTab] = useState('orders');
  const { data: open } = useGetReturnsQuery({ scope: 'open', limit: 1 }, { skip: !can('returns.manage') && !can('orders.manage') });
  const showReturns = can('returns.manage') || can('orders.manage');
  return (
    <>
      <PageHeader title="Orders" description="Every order placed in the store, with returns alongside." />
      {showReturns && <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'orders', label: 'Orders' }, { value: 'returns', label: 'Returns', count: open?.total }]} />}
      {tab === 'orders' || !showReturns ? <OrdersTable /> : <ReturnsTable />}
    </>
  );
}

function ShipModal({ open, onClose, onConfirm, loading }) {
  const couriers = useCouriers();
  const { register, handleSubmit, formState: { errors } } = useForm({ values: { courier: couriers[0], trackingNumber: '' }, resetOptions: { keepDirtyValues: true } });
  const submit = handleSubmit(onConfirm);
  return (
    <Modal open={open} onClose={onClose} title="Mark as shipped" description="The customer is emailed these tracking details." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={loading}>Mark shipped</Button></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Courier"><Select {...register('courier')} options={couriers.map((c) => ({ value: c, label: c }))} /></Field>
        <Field label="Tracking / AWB number" error={errors.trackingNumber?.message} required>
          <Input {...register('trackingNumber', { required: 'Enter the tracking number', pattern: { value: /^[\w-]{4,40}$/, message: 'Letters, numbers and dashes only' } })} />
        </Field>
      </form>
    </Modal>
  );
}

const REFUND_STATUS = { pending: 'In progress', processed: 'Completed', failed: 'Failed' };

export function OrderDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { can, user } = useAuth();
  const { data: o, isLoading, isError, error, refetch } = useGetOrderQuery({ id });
  const { data: staff = [] } = useGetEmployeesQuery(undefined, { skip: !can('orders.manage') });
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();
  const [cancelOrder, { isLoading: cancelling }] = useCancelOrderMutation();
  const [addNote, { isLoading: noting }] = useAddOrderNoteMutation();
  const [assign] = useAssignOrderMutation();
  const [retryRefund, { isLoading: retrying }] = useRetryRefundMutation();
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const cancel = useDisclosure();
  const ship = useDisclosure();
  useDocumentTitle(o ? `Order ${o.number}` : 'Order');

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;

  const canManage = can('orders.manage');
  const canProcess = canManage || can('orders.process');
  const next = (o.allowedTransitions || []).filter((s) => s !== 'cancelled' && !(s === 'processing' && o.paymentStatus !== 'paid'));
  const move = (status, extra = {}) => toast.run(updateStatus({ id: o.id, status, ...extra }), `Order ${status}`);
  const a = o.shippingAddress;
  const failedRefund = o.payment?.refunds?.some((r) => r.status === 'failed');

  return (
    <>
      <PageHeader
        title={`Order ${o.number}`}
        description={`Placed ${formatDateTime(o.placedAt)}`}
        actions={
          <>
            <Button variant="outline" icon={FileText} to={`/admin/orders/${o.id}/invoice`}>Invoice</Button>
            <Button variant="outline" icon={Printer} onClick={() => window.print()}>Print</Button>
            {canProcess && next.map((s) => (
              <Button key={s} loading={updating} onClick={() => (s === 'shipped' ? ship.open() : move(s))}>{ACTION_LABEL[s]}</Button>
            ))}
            {canManage && (o.allowedTransitions || []).includes('cancelled') && <Button variant="danger-ghost" icon={Ban} onClick={() => cancel.open()}>Cancel</Button>}
          </>
        }
      >
        <Breadcrumbs className="mb-2" items={[{ label: 'Orders', to: '/admin/orders' }, { label: o.number }]} />
      </PageHeader>
      {o.status === 'pending' && <p className="mb-6 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">Waiting for online payment. It moves to processing automatically when Razorpay confirms the payment{o.reservationExpiresAt ? `, or is cancelled at ${formatDateTime(o.reservationExpiresAt)}` : ''}.</p>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Items" action={<div className="flex gap-2"><StatusBadge status={o.status} /><StatusBadge status={o.paymentStatus} /></div>} />
            <ul className="divide-y divide-line">
              {o.items.map((it) => (
                <li key={it.variantId} className="flex flex-wrap items-center gap-4 px-5 py-3">
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage src={it.image} tone={it.tone} label="" /></span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium">{it.name}</p><p className="text-xs text-ink-muted">{it.variantLabel} · {it.sku}{it.returnedQuantity ? ` · ${it.returnedQuantity} returned` : ''}</p></div>
                  <p className="text-sm text-ink-soft">{formatPrice(it.price)} × {it.quantity}</p>
                  <p className="w-20 text-right text-sm font-medium tabular-nums">{formatPrice(it.price * it.quantity)}</p>
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-5 py-3">
              <DescriptionList items={[
                { label: 'Subtotal', value: formatPrice(o.subtotal) },
                { label: `Shipping · ${o.shippingMethod}`, value: o.shipping ? formatPrice(o.shipping) : 'Free' },
                ...(o.codFee ? [{ label: 'COD fee', value: formatPrice(o.codFee) }] : []),
                ...(o.discount ? [{ label: `Discount (${o.couponCode})`, value: `−${formatPrice(o.discount)}` }] : []),
                ...(o.tax ? [{ label: o.taxInclusive ? `${o.taxLabel} included` : o.taxLabel, value: formatPrice(o.tax) }] : []),
                { label: 'Total', value: formatPrice(o.total) },
                ...(o.refundedAmount ? [{ label: 'Refunded', value: formatPrice(o.refundedAmount) }] : []),
              ]} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Timeline" />
            <ol className="space-y-4 p-5">
              {[...o.timeline].reverse().map((e, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-gold-500' : 'bg-line-strong'}`} />
                  <div><p className={i === 0 ? 'font-medium' : ''}>{e.label}</p><p className="text-xs text-ink-muted">{formatDateTime(e.at)}{e.by ? ` · ${e.by}` : ''}</p></div>
                </li>
              ))}
            </ol>
          </Card>

          <Card>
            <CardHeader title="Internal notes" description="Only visible to staff." />
            <div className="p-5">
              {o.internalNotes.length === 0 ? <p className="text-sm text-ink-muted">No notes yet.</p> : (
                <ul className="mb-4 space-y-3">
                  {o.internalNotes.map((n) => (
                    <li key={n.id} className="rounded-lg bg-sunken px-3 py-2 text-sm"><p>{n.text}</p><p className="mt-1 text-xs text-ink-muted">{n.author} · {timeAgo(n.at)}</p></li>
                  ))}
                </ul>
              )}
              <form
                className="mt-3 flex flex-col gap-2 sm:flex-row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!note.trim()) return;
                  if (await toast.run(addNote({ id: o.id, text: note.trim() }), 'Note added')) setNote('');
                }}
              >
                <Textarea rows={1} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={`Add a note as ${user?.name}…`} aria-label="New internal note" className="sm:flex-1" />
                <Button type="submit" variant="secondary" loading={noting} disabled={!note.trim()}>Add note</Button>
              </form>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Customer" />
            <div className="space-y-3 p-5 text-sm">
              <div className="flex items-center gap-3">
                <Avatar name={o.customerName} />
                {o.customer && can('customers.view') ? <Link to={`/admin/customers/${o.customer.id}`} className="font-medium hover:text-gold-600">{o.customerName}</Link> : <p className="font-medium">{o.customerName}</p>}
              </div>
              <p className="flex items-center gap-2 break-all text-ink-soft"><Mail className="h-4 w-4 shrink-0" /> {o.customerEmail}</p>
              {a.phone && <p className="flex items-center gap-2 text-ink-soft"><Phone className="h-4 w-4" /> {a.phone}</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Fulfilment" />
            <div className="space-y-3 p-5 text-sm">
              <p className="flex gap-2 text-ink-soft"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /><span>{a.name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}</span></p>
              {o.trackingNumber ? <p>{o.courier} · <span className="font-mono text-xs">{o.trackingNumber}</span>{o.trackingUrl && <> · <a href={o.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-gold-600 hover:underline">Track</a></>}</p> : <p className="text-ink-muted">Not shipped yet.</p>}
              {canManage && ['pending', 'processing', 'packed'].includes(o.status) ? (
                <Field label="Assigned packer">
                  <Select value={o.assignedTo?.id || ''} onChange={(e) => toast.run(assign({ id: o.id, userId: e.target.value || null }), 'Assignment updated')} placeholder="Unassigned" options={staff.map((s) => ({ value: s.id, label: s.name }))} />
                </Field>
              ) : (
                o.assignedTo && <p className="text-ink-soft">Handled by {o.assignedTo.name}</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Payment" />
            <div className="p-5 text-sm">
              <DescriptionList items={[
                { label: 'Method', value: paymentMethodLabel(o.paymentMethod) },
                { label: 'Status', value: <StatusBadge status={o.paymentStatus} /> },
                ...(o.payment?.providerPaymentId ? [{ label: 'Razorpay ID', value: <span className="font-mono text-xs">{o.payment.providerPaymentId}</span> }] : []),
              ]} />
              {o.payment?.refunds?.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
                  {o.payment.refunds.map((r, i) => <li key={i} className="flex justify-between gap-2"><span className="text-ink-soft">{r.reason}</span><span>{formatPrice(r.amount)} · {REFUND_STATUS[r.status]}</span></li>)}
                </ul>
              )}
              {failedRefund && canManage && <Button className="mt-3 w-full" size="sm" variant="outline" icon={RotateCcw} loading={retrying} onClick={() => toast.run(retryRefund({ paymentId: o.payment.id }), 'Refund retried')}>Retry failed refund</Button>}
            </div>
          </Card>
        </div>
      </div>

      <ShipModal open={ship.isOpen} onClose={ship.close} loading={updating} onConfirm={async (v) => { if (await move('shipped', v)) ship.close(); }} />
      <ConfirmDialog
        open={cancel.isOpen}
        onClose={() => { cancel.close(); setReason(''); }}
        loading={cancelling}
        title={`Cancel order ${o.number}?`}
        description={
          <span className="block space-y-3">
            <span className="block">Stock is returned to inventory{o.paymentStatus === 'paid' ? ` and ${formatPrice(o.total)} is refunded through Razorpay` : ''}. The customer is emailed. This can't be undone.</span>
            <Input aria-label="Reason for cancelling" placeholder="Reason (shown to the customer)" value={reason} onChange={(e) => setReason(e.target.value)} />
          </span>
        }
        confirmLabel="Cancel order"
        onConfirm={async () => {
          if (reason.trim().length < 3) return toast.error('Give a reason for the cancellation');
          if (await toast.run(cancelOrder({ id: o.id, reason: reason.trim() }), 'Order cancelled')) {
            cancel.close();
            setReason('');
          }
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */
export function CustomersPage() {
  useDocumentTitle('Customers');
  const [params, setParams] = useState({ page: 1 });
  const { data, isLoading, isError, error, refetch } = useGetCustomersQuery({ ...params, limit: 15 });
  return (
    <>
      <PageHeader title="Customers" description={data ? `${data.total} customers.` : 'Registered customers.'} />
      <DataTable
        remote
        total={data?.total || 0}
        onQueryChange={setParams}
        data={data?.items || []}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        pageSize={15}
        searchKeys={['name']}
        searchPlaceholder="Search name, email or phone"
        filters={[
          { key: 'status', label: 'All statuses', options: statusOptions(['active', 'blocked']) },
          { key: 'marketing', label: 'Marketing', options: [{ value: 'yes', label: 'Opted in' }, { value: 'no', label: 'Not opted in' }] },
        ]}
        columns={[
          { key: 'name', header: 'Customer', sortable: true, cell: (c) => <div className="flex items-center gap-3"><Avatar name={c.name} size="sm" /><div><Link to={`/admin/customers/${c.id}`} className="font-medium hover:text-gold-600">{c.name}</Link><p className="text-xs text-ink-muted">{c.email}</p></div></div> },
          { key: 'orderCount', header: 'Orders', align: 'right', sortable: true },
          { key: 'totalSpent', header: 'Spent', align: 'right', sortable: true, cell: (c) => <span className="tabular-nums">{formatPrice(c.totalSpent)}</span> },
          { key: 'lastOrderAt', header: 'Last order', hideBelow: 'md', sortable: true, cell: (c) => (c.lastOrderAt ? timeAgo(c.lastOrderAt) : '—') },
          { key: 'createdAt', header: 'Joined', hideBelow: 'lg', sortable: true, cell: (c) => formatDate(c.createdAt) },
          { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
        ]}
      />
    </>
  );
}

export function CustomerDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { can } = useAuth();
  const { data: c, isLoading, isError, error, refetch } = useGetCustomerQuery({ id });
  const [setStatus, { isLoading: saving }] = useSetCustomerStatusMutation();
  const confirm = useDisclosure();
  useDocumentTitle(c?.name || 'Customer');

  if (isLoading) return <Skeleton className="h-[500px] w-full" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  const blocked = c.status === 'blocked';

  return (
    <>
      <PageHeader
        title={c.name}
        description={`Customer since ${formatDate(c.createdAt)}`}
        actions={can('customers.manage') && <Button variant={blocked ? 'secondary' : 'danger-ghost'} icon={blocked ? UserCheck : ShieldOff} onClick={() => confirm.open()}>{blocked ? 'Unblock' : 'Block customer'}</Button>}
      >
        <Breadcrumbs className="mb-2" items={[{ label: 'Customers', to: '/admin/customers' }, { label: c.name }]} />
      </PageHeader>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[320px_1fr]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center gap-3"><Avatar name={c.name} size="lg" /><div><p className="font-semibold">{c.name}</p><StatusBadge status={c.status} /></div></div>
            <DescriptionList className="mt-4" items={[
              { label: 'Email', value: <span className="break-all">{c.email}</span> },
              { label: 'Phone', value: c.phone || '—' },
              { label: 'Orders', value: c.orderCount },
              { label: 'Total spent', value: formatPrice(c.totalSpent) },
              { label: 'Marketing', value: c.marketingOptIn ? 'Opted in' : 'No' },
            ]} />
          </Card>
          <Card>
            <CardHeader title="Addresses" />
            <ul className="divide-y divide-line">
              {c.addresses.length === 0 && <li className="p-5 text-sm text-ink-muted">None saved.</li>}
              {c.addresses.map((a) => <li key={a.id} className="p-5 text-sm text-ink-soft"><p className="font-medium text-ink">{a.label}{a.isDefault && ' · Default'}</p>{a.line1}, {a.city}, {a.state} {a.postalCode}</li>)}
            </ul>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Orders" />
            {c.orders.length === 0 ? <EmptyState title="No orders yet" /> : (
              <ul className="divide-y divide-line">
                {c.orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    <Link to={`/admin/orders/${o.id}`} className="font-medium hover:text-gold-600">{o.number}</Link>
                    <span className="text-ink-muted">{formatDate(o.placedAt)}</span>
                    <span className="ml-auto"><StatusBadge status={o.status} /></span>
                    <span className="w-20 text-right tabular-nums">{formatPrice(o.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Reviews" />
            {c.reviews.length === 0 ? <p className="p-5 text-sm text-ink-muted">No reviews.</p> : (
              <ul className="divide-y divide-line">
                {c.reviews.map((r) => <li key={r.id} className="px-5 py-3 text-sm"><div className="flex items-center gap-2"><Rating value={r.rating} size="xs" /><span className="font-medium">{r.title}</span><StatusBadge status={r.status} className="ml-auto" /></div><p className="mt-1 text-xs text-ink-muted">{r.productName}</p></li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={saving}
        tone={blocked ? 'primary' : 'danger'}
        title={blocked ? `Unblock ${c.name}?` : `Block ${c.name}?`}
        description={blocked ? 'They will be able to sign in and place orders again.' : 'They are signed out everywhere and can no longer sign in or order. Existing orders are not affected.'}
        confirmLabel={blocked ? 'Unblock' : 'Block'}
        onConfirm={async () => { if (await toast.run(setStatus({ id: c.id, status: blocked ? 'active' : 'blocked' }), blocked ? 'Customer unblocked' : 'Customer blocked')) confirm.close(); }}
      />
    </>
  );
}
