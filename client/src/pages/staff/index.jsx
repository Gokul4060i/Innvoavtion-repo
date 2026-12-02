/**
 * Employee workspace. Every screen is filtered to what the signed-in employee's
 * role allows, and task lists only show records assigned to them.
 */
import { useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  ListChecks, Clock, AlertTriangle, CheckCircle2, PackageCheck, Truck, ArrowRight, Square, CheckSquare, MessageSquare, Send, Undo2, LifeBuoy, Printer,
} from 'lucide-react';
import {
  PageHeader, Card, CardHeader, StatusBadge, Badge, Button, Tabs, Select, Textarea, Input, Field, Skeleton, SkeletonRows, ErrorState, EmptyState,
  ProductImage, Avatar, DescriptionList, Breadcrumbs, Modal, ConfirmDialog, DataTable, Notice,
} from '@/components/ui';
import { InventoryTable, MovementsTable } from '@/features/inventory/InventoryViews';
import { useGetMyTasksQuery, useGetTaskQuery, useUpdateTaskMutation, useGetActivityQuery, TASK_STATUSES, TASK_TYPES } from '@/features/tasks/tasksApi';
import { useGetOrderQueueQuery, useGetOrderQuery, useUpdateOrderStatusMutation, useAddOrderNoteMutation, useAssignOrderMutation } from '@/features/orders/ordersApi';
import { useGetReturnsQuery, useUpdateReturnMutation, useAssignReturnMutation, RETURN_NEXT } from '@/features/orders/returnsApi';
import { useGetTicketsQuery, useReplyTicketMutation, useAssignTicketMutation } from '@/features/customers/customersApi';
import { useGetEmployeeQuery, useGetPermissionCatalogueQuery } from '@/features/employees/employeesApi';
import { ChangePassword } from '@/pages/account/AccountPages';
import { useAuth } from '@/features/auth/permissions';
import { useCouriers } from '@/features/settings/settingsApi';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { formatDate, formatDateTime, timeAgo, titleCase, cn } from '@/utils/format';

const isOverdue = (t) => t.status !== 'done' && new Date(t.dueAt).getTime() < Date.now() - 3600000;
const RELATED_LINK = { order: (id) => `/staff/orders/${id}`, return: () => '/staff/returns', ticket: () => '/staff/support', product: () => '/staff/inventory', category: () => '/staff/inventory', inventory: () => '/staff/inventory' };
const RELATED_PERM = { order: 'orders.process', return: 'returns.manage', ticket: 'support.manage', product: 'inventory.view', category: 'inventory.view', inventory: 'inventory.view' };

/* ------------------------------------------------------------------ */
/* Tasks dashboard                                                     */
/* ------------------------------------------------------------------ */
function TaskRow({ t }) {
  return (
    <li>
      <Link to={`/staff/tasks/${t.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-sunken/50">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', t.priority === 'high' ? 'bg-danger' : t.priority === 'low' ? 'bg-line-strong' : 'bg-info')} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{t.title}</p>
          <p className="text-xs text-ink-muted">{TASK_TYPES[t.type] || 'Task'} · due {formatDate(t.dueAt)}{isOverdue(t) && <span className="ml-1 font-medium text-danger-fg">· overdue</span>}</p>
        </div>
        <StatusBadge status={t.status} />
      </Link>
    </li>
  );
}

export function TasksPage() {
  useDocumentTitle('My tasks');
  const { user, can } = useAuth();
  const { data: tasks = [], isLoading, isError, error, refetch } = useGetMyTasksQuery();
  const { data: orders = [] } = useGetOrderQueueQuery(undefined, { skip: !can('orders.process') });
  const [tab, setTab] = useState('open');
  const open = tasks.filter((t) => t.status !== 'done');
  const list = tab === 'open' ? open : tasks.filter((t) => t.status === 'done');
  const toProcess = orders.filter((o) => ['processing', 'packed'].includes(o.status) && (!o.assignedTo || o.assignedTo.id === user?.id)).length;

  return (
    <>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.name.split(' ')[0]}`} description={[user?.title, user?.roleName].filter(Boolean).join(' · ')} />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { icon: ListChecks, label: 'Open tasks', n: open.length },
          { icon: Clock, label: 'In progress', n: tasks.filter((t) => t.status === 'in_progress').length },
          { icon: AlertTriangle, label: 'Overdue', n: tasks.filter(isOverdue).length, warn: true },
          can('orders.process') ? { icon: PackageCheck, label: 'Orders to pack / ship', n: toProcess, to: '/staff/orders' } : { icon: CheckCircle2, label: 'Completed', n: tasks.filter((t) => t.status === 'done').length },
        ].map((s) => {
          const body = (
            <>
              <div className="flex items-center justify-between"><p className="text-sm text-ink-muted">{s.label}</p><s.icon className={cn('h-4 w-4', s.warn && s.n ? 'text-danger-fg' : 'text-ink-muted')} /></div>
              <p className={cn('mt-2 text-2xl font-semibold', s.warn && s.n && 'text-danger-fg')}>{isLoading ? '–' : s.n}</p>
            </>
          );
          return s.to ? <Link key={s.label} to={s.to} className="card p-5 transition hover:border-gold-300">{body}</Link> : <Card key={s.label} className="p-5">{body}</Card>;
        })}
      </div>
      <Card>
        <div className="px-5 pt-3"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'open', label: 'Open', count: open.length }, { value: 'done', label: 'Done', count: tasks.length - open.length }]} /></div>
        {isLoading ? <SkeletonRows rows={4} className="p-5" /> : isError ? <ErrorState error={error} onRetry={refetch} /> : list.length === 0 ? (
          <EmptyState icon={CheckCircle2} title={tab === 'open' ? 'Nothing assigned right now' : 'No completed tasks yet'} description={tab === 'open' ? 'New tasks from your manager will appear here.' : undefined} />
        ) : (
          <ul className="divide-y divide-line">
            {[...list].sort((a, b) => (b.priority === 'high') - (a.priority === 'high') || new Date(a.dueAt) - new Date(b.dueAt)).map((t) => <TaskRow key={t.id} t={t} />)}
          </ul>
        )}
      </Card>
    </>
  );
}

export function TaskDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { can } = useAuth();
  const { data: t, isLoading, isError, error, refetch } = useGetTaskQuery({ id });
  const [update, { isLoading: saving }] = useUpdateTaskMutation();
  const [note, setNote] = useState('');
  useDocumentTitle(t?.title || 'Task');

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError) {
    return error?.status === 403 || error?.status === 404
      ? <EmptyState title="Task not available" description={error.data?.message} action={<Button to="/staff">Back to my tasks</Button>} className="card" />
      : <ErrorState error={error} onRetry={refetch} />;
  }

  const relatedTo = t.relatedType && RELATED_LINK[t.relatedType]?.(t.relatedId);
  const relatedAllowed = t.relatedType && can(RELATED_PERM[t.relatedType]);

  return (
    <>
      <PageHeader title={t.title}>
        <Breadcrumbs className="mb-2" items={[{ label: 'My tasks', to: '/staff' }, { label: TASK_TYPES[t.type] || 'Task' }]} />
      </PageHeader>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card className="p-5">
            <p className="text-sm leading-relaxed text-ink-soft">{t.description || 'No extra details.'}</p>
            {relatedTo && relatedAllowed && <Button className="mt-4" variant="secondary" iconRight={ArrowRight} to={relatedTo}>Open related {t.relatedType}</Button>}
          </Card>
          <Card>
            <CardHeader title="Notes" description="Visible to you and managers." />
            <div className="p-5">
              {t.notes.length === 0 ? <p className="text-sm text-ink-muted">No notes yet.</p> : (
                <ul className="mb-4 space-y-3">
                  {t.notes.map((n) => (
                    <li key={n.id} className="flex gap-3"><Avatar name={n.author} size="sm" /><div className="rounded-lg bg-sunken px-3 py-2 text-sm"><p>{n.text}</p><p className="mt-1 text-xs text-ink-muted">{n.author} · {timeAgo(n.at)}</p></div></li>
                  ))}
                </ul>
              )}
              <form
                className="mt-3 flex flex-col gap-2 sm:flex-row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!note.trim()) return;
                  if (await toast.run(update({ id: t.id, note }), 'Note added')) setNote('');
                }}
              >
                <Textarea rows={1} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add an update…" aria-label="New note" className="sm:flex-1" />
                <Button type="submit" variant="secondary" icon={MessageSquare} loading={saving} disabled={!note.trim()}>Add note</Button>
              </form>
            </div>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader title="Status" />
          <div className="space-y-4 p-5">
            <Field label="Update status">
              <Select value={t.status} onChange={(e) => toast.run(update({ id: t.id, status: e.target.value }), `Moved to ${titleCase(e.target.value)}`)} options={TASK_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))} />
            </Field>
            {t.status !== 'done' && <Button className="w-full" icon={CheckCircle2} loading={saving} onClick={() => toast.run(update({ id: t.id, status: 'done' }), 'Task completed')}>Mark as done</Button>}
            <DescriptionList items={[
              { label: 'Priority', value: <StatusBadge status={t.priority === 'low' ? 'draft' : t.priority} /> },
              { label: 'Due', value: <span className={isOverdue(t) ? 'text-danger-fg' : ''}>{formatDateTime(t.dueAt)}</span> },
              { label: 'Created', value: formatDate(t.createdAt) },
            ]} />
          </div>
        </Card>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Orders to process + packing / dispatch workflow                     */
/* ------------------------------------------------------------------ */
export function OrderQueuePage() {
  useDocumentTitle('Orders to process');
  const { user } = useAuth();
  const { data = [], isLoading, isError, error, refetch } = useGetOrderQueueQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true });
  const [tab, setTab] = useState('processing');
  const groups = {
    processing: data.filter((o) => o.status === 'processing'),
    packed: data.filter((o) => o.status === 'packed'),
    pending: data.filter((o) => o.status === 'pending'),
  };
  const list = groups[tab];
  return (
    <>
      <PageHeader title="Orders to process" description="Oldest first. Opening an order and packing it claims it for you." actions={<Button variant="outline" onClick={refetch}>Refresh</Button>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[
        { value: 'processing', label: 'To pack', count: groups.processing.length },
        { value: 'packed', label: 'To dispatch', count: groups.packed.length },
        { value: 'pending', label: 'Awaiting payment', count: groups.pending.length },
      ]} />
      {isLoading ? <SkeletonRows rows={4} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : list.length === 0 ? (
        <EmptyState icon={PackageCheck} title="Queue is clear" description="Nothing waiting in this stage." className="card" />
      ) : (
        <ul className="space-y-3">
          {list.map((o) => (
            <li key={o.id}>
              <Link to={`/staff/orders/${o.id}`} className="card flex flex-col gap-3 p-4 transition hover:border-gold-300 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{o.number} <span className="text-sm font-normal text-ink-muted">· {o.customerName}</span></p>
                  <p className="text-xs text-ink-muted">{o.items.reduce((n, i) => n + i.quantity, 0)} items · {o.shippingMethod} · {o.shippingAddress.city} · placed {timeAgo(o.placedAt)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {o.assignedTo ? <Badge tone={o.assignedTo.id === user.id ? 'brand' : 'neutral'}>{o.assignedTo.id === user.id ? 'Yours' : o.assignedTo.name}</Badge> : <Badge tone="warning">Unclaimed</Badge>}
                  {o.paymentMethod === 'cod' && <Badge tone="warning">COD</Badge>}
                  <StatusBadge status={o.status} />
                  <ArrowRight className="h-4 w-4 text-ink-muted" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function PackOrderPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: o, isLoading, isError, error, refetch } = useGetOrderQuery({ id });
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();
  const [addNote] = useAddOrderNoteMutation();
  const [claim, { isLoading: claiming }] = useAssignOrderMutation();
  const { user } = useAuth();
  const [picked, setPicked] = useState({});
  const [checks, setChecks] = useState({ packaging: false, slip: false });
  const couriers = useCouriers();
  const [courierChoice, setCourier] = useState('');
  const courier = courierChoice || couriers[0];
  const [tracking, setTracking] = useState('');
  const [note, setNote] = useState('');
  const confirm = useDisclosure();
  useDocumentTitle(o ? `Pack ${o.number}` : 'Order');

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;

  const allPicked = o.items.every((it) => picked[it.variantId]);
  const readyToPack = allPicked && checks.packaging && checks.slip;
  const step = o.status === 'processing' ? 'pack' : o.status === 'packed' ? 'dispatch' : 'other';
  const a = o.shippingAddress;

  const pack = async () => {
    if (await toast.run(updateStatus({ id: o.id, status: 'packed' }), `${o.number} packed`, 'Now waiting for dispatch.')) setPicked({});
  };
  const trackingValid = /^[\w-]{4,40}$/.test(tracking.trim());
  const dispatch = async () => {
    const ok = await toast.run(updateStatus({ id: o.id, status: 'shipped', courier, trackingNumber: tracking.trim() }), `${o.number} dispatched`, `Customer emailed ${courier} tracking.`);
    if (ok) {
      confirm.close();
      navigate('/staff/orders');
    }
  };

  return (
    <>
      <PageHeader
        title={`${step === 'pack' ? 'Pack' : step === 'dispatch' ? 'Dispatch' : 'Order'} ${o.number}`}
        description={`${o.customerName} · ${o.shippingMethod} · placed ${formatDateTime(o.placedAt)}`}
        actions={<Button variant="outline" icon={Printer} onClick={() => window.print()}>Print packing slip</Button>}
      >
        <Breadcrumbs className="mb-2" items={[{ label: 'Orders to process', to: '/staff/orders' }, { label: o.number }]} />
      </PageHeader>

      <ol className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Fulfilment steps">
        {['Pick items', 'Pack & check', 'Dispatch'].map((label, i) => {
          const done = (i < 2 && ['packed', 'shipped', 'delivered'].includes(o.status)) || (i === 2 && ['shipped', 'delivered'].includes(o.status));
          const current = (i < 2 && step === 'pack') || (i === 2 && step === 'dispatch');
          return (
            <li key={label} className={cn('flex items-center gap-2 rounded-full px-3 py-1.5', done ? 'bg-success-soft text-success-fg' : current ? 'bg-gold font-medium text-on-gold' : 'bg-sunken text-ink-muted')} aria-current={current ? 'step' : undefined}>
              {done ? <CheckCircle2 className="h-4 w-4" /> : <span className="text-xs font-semibold">{i + 1}</span>} {label}
            </li>
          );
        })}
      </ol>

      {step === 'other' && (
        <Notice className="mb-6">This order is <strong>{o.status}</strong>, so there's nothing to pack or dispatch. {o.status === 'pending' && 'It joins the packing queue automatically once the online payment is confirmed.'}</Notice>
      )}
      {['pack', 'dispatch'].includes(step) && o.assignedTo?.id === user.id && (
        <p className="mb-4 text-sm text-ink-muted">
          You're working on this order.{' '}
          <button type="button" className="text-gold-600 underline" onClick={async () => { if (await toast.run(claim({ id: o.id, userId: null }), 'Order released', 'It is back in the queue for anyone to pick up.')) navigate('/staff/orders'); }}>
            Release it
          </button>{' '}
          if you can't finish.
        </p>
      )}
      {['pack', 'dispatch'].includes(step) && !o.assignedTo && (
        <Notice className="mb-6">
          Nobody has claimed this order yet. <Button size="xs" variant="secondary" className="ml-2" loading={claiming} onClick={() => toast.run(claim({ id: o.id, userId: user.id }), 'Order claimed')}>Claim it</Button>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Pick list" description={step === 'pack' ? 'Tick each line as you take it off the shelf.' : undefined} />
            <ul className="divide-y divide-line">
              {o.items.map((it) => {
                const on = !!picked[it.variantId] || step !== 'pack';
                return (
                  <li key={it.variantId}>
                    <button type="button" disabled={step !== 'pack'} onClick={() => setPicked((p) => ({ ...p, [it.variantId]: !p[it.variantId] }))} aria-pressed={on} className="flex w-full items-center gap-4 px-5 py-3 text-left transition hover:bg-sunken/50 disabled:cursor-default disabled:hover:bg-transparent">
                      {on ? <CheckSquare className="h-5 w-5 shrink-0 text-gold-600" /> : <Square className="h-5 w-5 shrink-0 text-ink-muted" />}
                      <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage tone={it.tone} label="" /></span>
                      <span className="min-w-0 flex-1"><span className={cn('block text-sm font-medium', on && step === 'pack' && 'text-ink-muted line-through')}>{it.name}</span><span className="text-xs text-ink-muted">{it.variantLabel} · <span className="font-mono">{it.sku}</span></span></span>
                      <span className="text-lg font-semibold tabular-nums">×{it.quantity}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          {step === 'pack' && (
            <Card className="p-5">
              <p className="mb-3 text-sm font-medium">Before sealing the box</p>
              <div className="space-y-2">
                {[['packaging', 'Items wrapped, box sealed with paper tape'], ['slip', 'Packing slip placed inside']].map(([k, label]) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-gold-600" checked={checks[k]} onChange={(e) => setChecks((c) => ({ ...c, [k]: e.target.checked }))} /> {label}
                  </label>
                ))}
              </div>
              <Button className="mt-5" icon={PackageCheck} disabled={!readyToPack} loading={updating} onClick={pack}>Mark as packed</Button>
              {!readyToPack && <p className="mt-2 text-xs text-ink-muted">Pick every line and tick both checks to continue.</p>}
            </Card>
          )}

          {step === 'dispatch' && (
            <Card className="p-5">
              <p className="mb-4 text-sm font-medium">Hand over to courier</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Courier"><Select value={courier} onChange={(e) => setCourier(e.target.value)} options={couriers.map((c) => ({ value: c, label: c }))} /></Field>
                <Field label="Tracking / AWB number" error={tracking && !trackingValid ? 'Letters, numbers and dashes only (4+ characters)' : undefined} required><Input value={tracking} onChange={(e) => setTracking(e.target.value)} /></Field>
              </div>
              <Button className="mt-5" icon={Truck} disabled={!trackingValid} onClick={() => confirm.open()}>Dispatch order</Button>
            </Card>
          )}

          <Card>
            <CardHeader title="Internal notes" />
            <div className="p-5">
              {o.internalNotes.length > 0 && <ul className="mb-3 space-y-2">{o.internalNotes.map((n) => <li key={n.id} className="rounded-lg bg-sunken px-3 py-2 text-sm">{n.text}<p className="text-xs text-ink-muted">{n.author} · {timeAgo(n.at)}</p></li>)}</ul>}
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={async (e) => { e.preventDefault(); if (note.trim() && (await toast.run(addNote({ id: o.id, text: note.trim() }), 'Note added'))) setNote(''); }}>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Customer asked for no invoice in box" aria-label="New note" />
                <Button type="submit" variant="secondary" disabled={!note.trim()}>Add</Button>
              </form>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5 text-sm">
            <p className="font-medium">Ship to</p>
            <p className="mt-2 leading-relaxed text-ink-soft">{a.name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}{a.phone && <><br />{a.phone}</>}</p>
          </Card>
          <Card className="p-5 text-sm">
            <DescriptionList items={[
              { label: 'Status', value: <StatusBadge status={o.status} /> },
              { label: 'Payment', value: `${o.paymentMethod} · ${o.paymentStatus}` },
              { label: 'Method', value: o.shippingMethod },
              ...(o.trackingNumber ? [{ label: 'Tracking', value: `${o.courier} ${o.trackingNumber}` }] : []),
            ]} />
            {o.paymentMethod === 'COD' && <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">Cash on delivery — courier collects payment.</p>}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={updating}
        tone="primary"
        title={`Dispatch ${o.number} with ${courier}?`}
        description="The customer is emailed the tracking number and the order leaves your queue."
        confirmLabel="Dispatch"
        onConfirm={dispatch}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Inventory (permission-checked)                                      */
/* ------------------------------------------------------------------ */
export function StaffInventoryPage() {
  useDocumentTitle('Inventory');
  const [tab, setTab] = useState('stock');
  return (
    <>
      <PageHeader title="Inventory" description="Check stock and record deliveries, counts and damage." />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'Stock levels' }, { value: 'movements', label: 'Recent movements' }]} />
      {tab === 'stock' ? <InventoryTable /> : <MovementsTable />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Returns queue                                                       */
/* ------------------------------------------------------------------ */
const RETURN_ACTION = { approved: 'Approve', rejected: 'Reject', received: 'Mark received', refunded: 'Issue refund' };

export function ReturnsQueuePage() {
  useDocumentTitle('Returns queue');
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState('mine');
  const mine = useGetReturnsQuery({ scope: 'mine' });
  const unassigned = useGetReturnsQuery({ scope: 'unassigned' });
  const closed = useGetReturnsQuery({ scope: 'closed' });
  const [update] = useUpdateReturnMutation();
  const [assign] = useAssignReturnMutation();
  const q = { mine, unassigned, closed }[tab];
  const openMine = (mine.data?.items || []).filter((r) => RETURN_NEXT[r.status].length);
  const list = tab === 'mine' ? openMine : q.data?.items || [];
  return (
    <>
      <PageHeader title="Returns queue" description="Approve, receive and refund customer returns. Claim a return before working on it." />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'mine', label: 'Assigned to me', count: openMine.length }, { value: 'unassigned', label: 'Unassigned', count: unassigned.data?.total }, { value: 'closed', label: 'Closed' }]} />
      {q.isLoading ? <SkeletonRows rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : list.length === 0 ? (
        <EmptyState icon={Undo2} title="Nothing here" description={tab === 'unassigned' ? 'Every open return has an owner.' : undefined} className="card" />
      ) : (
        <ul className="space-y-3">
          {list.map((r) => (
            <li key={r.id} className="card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage tone={r.items[0].tone} label="" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{r.number} · {r.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</p>
                  <p className="text-xs text-ink-muted">{r.customerName} · order {r.orderNumber} · {timeAgo(r.createdAt)}</p>
                  <p className="mt-1 text-sm text-ink-soft">{r.reason} — wants a <strong>{r.resolution}</strong>{r.details ? ` · “${r.details}”` : ''}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
              {RETURN_NEXT[r.status].length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                  {!r.assigneeId && <Button size="sm" variant="outline" onClick={() => toast.run(assign({ id: r.id, userId: user.id }), `${r.number} assigned to you`)}>Assign to me</Button>}
                  {r.assigneeId === user.id && RETURN_NEXT[r.status].map((st) => (
                    <Button key={st} size="sm" variant={st === 'rejected' ? 'danger-ghost' : 'secondary'} onClick={() => toast.run(update({ id: r.id, status: st }), `${r.number}: ${RETURN_ACTION[st].toLowerCase()}`, st === 'received' ? 'Items returned to stock.' : st === 'refunded' ? 'Refund started — the customer is emailed.' : undefined)}>
                      {RETURN_ACTION[st]}
                    </Button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Support queue                                                       */
/* ------------------------------------------------------------------ */
function TicketThread({ ticket, onClose }) {
  const toast = useToast();
  const { user } = useAuth();
  const [reply, { isLoading }] = useReplyTicketMutation();
  const [assign] = useAssignTicketMutation();
  const [text, setText] = useState('');
  const mine = ticket?.assigneeId === user.id;
  const send = async (status) => {
    if (await toast.run(reply({ id: ticket.id, text: text.trim() || undefined, status }), text.trim() ? 'Reply sent' : `Marked ${status}`, text.trim() ? `Emailed to ${ticket.customerEmail}.` : undefined)) setText('');
  };
  return (
    <Modal
      open={!!ticket}
      onClose={onClose}
      size="lg"
      title={ticket ? `${ticket.number} · ${ticket.subject}` : ''}
      description={ticket ? `${ticket.customerName} <${ticket.customerEmail}> via ${ticket.channel}` : ''}
      footer={ticket && (
        mine ? (
          <>
            {ticket.status !== 'resolved' && <Button variant="outline" onClick={() => send('pending')} disabled={isLoading}>Mark pending</Button>}
            <Button variant="outline" onClick={() => send('resolved')} disabled={isLoading}>Resolve</Button>
            <Button icon={Send} loading={isLoading} disabled={!text.trim()} onClick={() => send()}>Send reply</Button>
          </>
        ) : !ticket.assigneeId ? (
          <Button onClick={() => toast.run(assign({ id: ticket.id }), 'Ticket picked up')}>Assign to me</Button>
        ) : (
          <p className="text-sm text-ink-muted">Assigned to another teammate.</p>
        )
      )}
    >
      {ticket && (
        <div className="space-y-4">
          <ul className="space-y-3">
            {ticket.messages.map((m) => (
              <li key={m.id} className={cn('flex gap-3', m.from === 'staff' && 'flex-row-reverse')}>
                <Avatar name={m.author} size="sm" />
                <div className={cn('max-w-[80%] rounded-xl px-3.5 py-2.5 text-sm', m.from === 'staff' ? 'bg-gold-50' : 'bg-sunken')}>
                  <p>{m.text}</p>
                  <p className="mt-1 text-xs text-ink-muted">{m.author} · {formatDateTime(m.at)}</p>
                </div>
              </li>
            ))}
          </ul>
          {mine && <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply…" aria-label="Reply" />}
        </div>
      )}
    </Modal>
  );
}

export function SupportQueuePage() {
  useDocumentTitle('Support queue');
  const { user } = useAuth();
  const { data: res, isLoading, isError, error, refetch } = useGetTicketsQuery();
  const data = useMemo(() => res?.items || [], [res]);
  const [openId, setOpenId] = useState(null);
  const rows = data;
  const ticket = data.find((t) => t.id === openId) || null;
  return (
    <>
      <PageHeader title="Support queue" description="Tickets assigned to you and unassigned tickets anyone can pick up." />
      <DataTable
        data={rows}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        searchKeys={['number', 'subject', 'customerName', 'customerEmail']}
        filters={[
          { key: 'status', label: 'All statuses', options: ['open', 'pending', 'resolved'].map((s) => ({ value: s, label: titleCase(s) })) },
          { key: 'owner', label: 'Anyone', options: [{ value: 'mine', label: 'Mine' }, { value: 'none', label: 'Unassigned' }], match: (t, v) => (v === 'mine' ? t.assigneeId === user.id : !t.assigneeId) },
        ]}
        emptyTitle="Inbox zero"
        emptyDescription="No open tickets for you."
        onRowClick={(t) => setOpenId(t.id)}
        columns={[
          { key: 'subject', header: 'Ticket', cell: (t) => <><p className="font-medium">{t.subject}</p><p className="text-xs text-ink-muted">{t.number} · {t.customerName}</p></> },
          { key: 'priority', header: 'Priority', hideBelow: 'sm', cell: (t) => (t.priority === 'high' ? <Badge tone="danger">High</Badge> : <span className="text-ink-muted">{titleCase(t.priority)}</span>) },
          { key: 'assigneeId', header: 'Owner', hideBelow: 'md', cell: (t) => (t.assigneeId ? 'You' : <Badge tone="warning">Unassigned</Badge>) },
          { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
          { key: 'createdAt', header: 'Opened', hideBelow: 'lg', cell: (t) => timeAgo(t.createdAt) },
          { key: 'open', header: <span className="sr-only">Open</span>, align: 'right', cell: (t) => <Button size="xs" variant="ghost" icon={LifeBuoy} onClick={(e) => { e.stopPropagation(); setOpenId(t.id); }}>Open</Button> },
        ]}
      />
      <TicketThread ticket={ticket} onClose={() => setOpenId(null)} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Activity & profile                                                  */
/* ------------------------------------------------------------------ */
export function ActivityPage() {
  useDocumentTitle('Activity history');
  const { data = [], isLoading, isError, error, refetch } = useGetActivityQuery();
  const byDay = data.reduce((acc, a) => {
    const d = formatDate(a.at, { weekday: 'long' });
    (acc[d] ||= []).push(a);
    return acc;
  }, {});
  return (
    <>
      <PageHeader title="Activity history" description="Everything you've done in the workspace, newest first." />
      {isLoading ? <SkeletonRows rows={5} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : data.length === 0 ? (
        <EmptyState title="No activity yet" description="Packing orders, adjusting stock and updating tasks will show up here." className="card" />
      ) : (
        <div className="space-y-6">
          {Object.entries(byDay).map(([dayLabel, items]) => (
            <section key={dayLabel}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{dayLabel}</h2>
              <Card as="ol" className="divide-y divide-line">
                {items.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <span>{a.text}</span>
                    <span className="shrink-0 text-xs text-ink-muted">{new Date(a.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
                  </li>
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

export function StaffProfilePage() {
  useDocumentTitle('My profile');
  const { user } = useAuth();
  const { data: e, isLoading } = useGetEmployeeQuery({ id: user.id });
  const { data: catalogue } = useGetPermissionCatalogueQuery();
  const labels = Object.fromEntries((catalogue?.groups || []).flatMap((g) => g.items.map((i) => [i.key, i.label])));
  return (
    <>
      <PageHeader title="My profile" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit p-6 text-center">
          <Avatar name={user.name} size="lg" className="mx-auto h-16 w-16 text-lg" />
          <p className="mt-3 font-semibold">{user.name}</p>
          <p className="text-sm text-ink-muted">{user.title}</p>
          {isLoading ? <Skeleton className="mt-5 h-32" /> : e && (
            <DescriptionList className="mt-5 text-left" items={[
              { label: 'Email', value: e.email },
              { label: 'Phone', value: e.phone || '—' },
              { label: 'Role', value: e.role?.name },
              { label: 'Joined', value: formatDate(e.joinedAt) },
            ]} />
          )}
          <p className="mt-4 text-xs text-ink-muted">To change these details, ask an administrator.</p>
        </Card>
        <div className="space-y-6">
        <Card>
          <CardHeader title="What you can access" description={`Granted by the ${user.roleName} role.`} />
          <ul className="grid grid-cols-1 gap-2 p-5 sm:grid-cols-2">
            {user.permissions.map((p) => (
              <li key={p} className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-success-fg" />{labels[p] || p}</li>
            ))}
          </ul>
        </Card>
        <ChangePassword />
        </div>
      </div>
    </>
  );
}
