/** Inventory table, stock-adjust dialog and movement log — shared by admin and employee workspaces. */
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { SlidersHorizontal, Lock } from 'lucide-react';
import { DataTable, Button, StatusBadge, Modal, Field, Input, Select, ProductImage, Badge } from '@/components/ui';
import { useGetInventoryQuery, useAdjustStockMutation, useGetStockMovementsQuery } from './inventoryApi';
import { useGetCategoriesQuery } from '@/features/categories/categoriesApi';
import { useAuth } from '@/features/auth/permissions';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { stockAdjustSchema } from '@/validations';
import { errorMessage } from '@/services/api';
import { formatDateTime, titleCase, formatNumber } from '@/utils/format';

const TYPE_HELP = {
  restock: 'Stock received from a supplier — adds to on-hand.',
  return: 'Customer return put back on the shelf — adds to on-hand.',
  damage: 'Damaged or lost stock — removes from on-hand.',
  adjustment: 'Correction after a count — use a negative number to reduce.',
};

export function AdjustStockModal({ open, onClose, row }) {
  const toast = useToast();
  const [adjust, { isLoading }] = useAdjustStockMutation();
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm({ resolver: zodResolver(stockAdjustSchema), defaultValues: { type: 'restock', quantity: '', note: '' } });
  useEffect(() => {
    if (open) reset({ type: 'restock', quantity: '', note: '' });
  }, [open, reset]);
  const type = watch('type');
  const qty = Number(watch('quantity')) || 0;
  const delta = type === 'restock' || type === 'return' ? Math.abs(qty) : type === 'damage' ? -Math.abs(qty) : qty;
  const submit = handleSubmit(async (v) => {
    try {
      const res = await adjust({ variantId: row.id, ...v }).unwrap();
      toast.success('Stock updated', `${row.sku}: ${row.stock} → ${res.stock}`);
      onClose();
    } catch (e) {
      toast.error('Stock not changed', errorMessage(e));
    }
  });
  return (
    <Modal open={open} onClose={onClose} title="Adjust stock" description={row ? `${row.productName} · ${row.variantLabel} (${row.sku})` : ''} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Save adjustment</Button></>}>
      {row && (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Type" hint={TYPE_HELP[type]}>
            <Select {...register('type')} options={Object.keys(TYPE_HELP).map((t) => ({ value: t, label: titleCase(t) }))} />
          </Field>
          <Field label="Quantity" error={errors.quantity?.message} required><Input inputMode="numeric" {...register('quantity')} /></Field>
          <Field label="Reason" error={errors.note?.message} hint="Recorded in the movement log and audit trail." required><Input {...register('note')} placeholder="e.g. Supplier PO-2291" /></Field>
          <div className="flex items-center justify-between rounded-lg bg-sunken px-4 py-3 text-sm">
            <span className="text-ink-soft">On hand after save</span>
            <span className="font-semibold tabular-nums">{row.stock} → <span className={row.stock + delta < 0 ? 'text-danger-fg' : ''}>{row.stock + delta}</span></span>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function InventoryTable() {
  const { can } = useAuth();
  const canUpdate = can('inventory.update');
  const [params, setParams] = useState({ page: 1 });
  const { data, isLoading, isError, error, refetch } = useGetInventoryQuery({ ...params, limit: 15 });
  const { data: categories = [] } = useGetCategoriesQuery({ includeInactive: true });
  const dialog = useDisclosure();
  const summary = data?.summary;

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {summary && (
          <>
            <Badge tone="danger">{summary.out} out of stock</Badge>
            <Badge tone="warning">{summary.low} low</Badge>
            <Badge>{formatNumber(summary.units)} units on hand</Badge>
          </>
        )}
        {!canUpdate && <Badge tone="info"><Lock className="h-3 w-3" /> View only — your role can't adjust stock</Badge>}
      </div>
      <DataTable
        remote
        total={data?.total || 0}
        onQueryChange={setParams}
        data={data?.items || []}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        pageSize={15}
        searchKeys={['productName']}
        searchPlaceholder="Search product or SKU"
        filters={[
          { key: 'level', label: 'All levels', options: [{ value: 'out', label: 'Out of stock' }, { value: 'low', label: 'Low stock' }, { value: 'ok', label: 'In stock' }] },
          { key: 'categoryId', label: 'All categories', options: categories.map((c) => ({ value: c.id, label: c.name })) },
        ]}
        columns={[
          { key: 'productName', header: 'Product', sortable: true, sortKey: 'product', cell: (r) => <div className="flex items-center gap-3"><span className="h-9 w-9 shrink-0 overflow-hidden rounded-md"><ProductImage tone={r.tone} label="" /></span><div className="min-w-0"><p className="font-medium">{r.productName}</p><p className="text-xs text-ink-muted">{r.variantLabel}</p></div></div> },
          { key: 'sku', header: 'SKU', hideBelow: 'md', sortable: true, cell: (r) => <span className="font-mono text-xs">{r.sku}</span> },
          { key: 'level', header: 'Status', cell: (r) => <StatusBadge status={r.level} /> },
          { key: 'stock', header: 'On hand', align: 'right', sortable: true, cell: (r) => <span className="font-medium tabular-nums">{r.stock}</span> },
          { key: 'lowStockThreshold', header: 'Reorder at', align: 'right', hideBelow: 'lg' },
          ...(canUpdate ? [{ key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', cell: (r) => <Button size="xs" variant="secondary" icon={SlidersHorizontal} onClick={() => dialog.open(r)}>Adjust</Button> }] : []),
        ]}
      />
      <AdjustStockModal open={dialog.isOpen} onClose={dialog.close} row={dialog.data} />
    </>
  );
}

export function MovementsTable() {
  const [params, setParams] = useState({ page: 1 });
  const { data, isLoading, isError, error, refetch } = useGetStockMovementsQuery({ ...params, limit: 15 });
  return (
    <DataTable
      remote
      total={data?.total || 0}
      onQueryChange={setParams}
      data={data?.items || []}
      loading={isLoading}
      error={isError && error}
      onRetry={refetch}
      pageSize={15}
      searchKeys={['productName']}
      searchPlaceholder="Search SKU, product, note or person"
      filters={[{ key: 'type', label: 'All types', options: ['sale', 'restock', 'adjustment', 'return', 'damage', 'cancellation', 'initial'].map((t) => ({ value: t, label: titleCase(t) })) }]}
      columns={[
        { key: 'at', header: 'When', cell: (m) => <span className="whitespace-nowrap">{formatDateTime(m.at)}</span> },
        { key: 'productName', header: 'Item', cell: (m) => <><p>{m.productName}</p><p className="text-xs text-ink-muted">{m.variantLabel} · {m.sku}</p></> },
        { key: 'type', header: 'Type', cell: (m) => <Badge tone={m.quantity > 0 ? 'success' : m.type === 'sale' ? 'neutral' : 'warning'}>{titleCase(m.type)}</Badge> },
        { key: 'quantity', header: 'Qty', align: 'right', cell: (m) => <span className={`font-medium tabular-nums ${m.quantity > 0 ? 'text-success-fg' : 'text-ink'}`}>{m.quantity > 0 ? '+' : ''}{m.quantity}</span> },
        { key: 'balanceAfter', header: 'Balance', align: 'right', hideBelow: 'md', cell: (m) => <span className="tabular-nums text-ink-soft">{m.balanceAfter ?? '—'}</span> },
        { key: 'note', header: 'Note', hideBelow: 'lg', cell: (m) => <span className="text-ink-soft">{m.note || m.reference || '—'}</span> },
        { key: 'actor', header: 'By', hideBelow: 'md' },
      ]}
    />
  );
}
