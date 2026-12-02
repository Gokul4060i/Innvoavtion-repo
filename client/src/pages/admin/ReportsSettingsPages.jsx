import { useEffect, useState, useCallback, useMemo } from 'react';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Download, IndianRupee, ShoppingBag, Package, Percent, Truck, XCircle, Plug, Plus, Trash2 } from 'lucide-react';
import {
  PageHeader, Card, CardHeader, StatCard, Button, Input, Field, Switch, Tabs, Skeleton, ErrorState, EmptyState, Badge,
} from '@/components/ui';
import { RevenueChart, OrdersBarChart, BreakdownBars } from '@/components/dashboard/charts';
import { ordersCsvUrl, reportCsvUrl, useGetReportQuery, useGetProductReportQuery, useGetCouponReportQuery } from '@/features/reports/reportsApi';
import { useAuth } from '@/features/auth/permissions';
import { useGetSettingsQuery, useSaveSettingsMutation } from '@/features/settings/settingsApi';
import { useToast } from '@/hooks/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { businessSettingsSchema, shippingSettingsSchema, paymentSettingsSchema, returnsSettingsSchema, taxSettingsSchema, courierSchema, authSettingsSchema } from '@/validations';
import { SetupChecklist } from '@/components/dashboard/SetupChecklist';
import { ONLINE_METHODS } from '@brightnest/shared';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { formatPrice, formatNumber, formatDate, cn } from '@/utils/format';

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400000));
const PRESETS = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
];

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */
export function ReportsPage() {
  useDocumentTitle('Reports');
  const [range, setRange] = useState({ from: daysAgo(29), to: iso(new Date()) });
  const [draft, setDraft] = useState(range);
  const invalid = !draft.from || !draft.to || draft.from > draft.to;
  const [view, setView] = useState('sales');
  const { can } = useAuth();
  const { data, isLoading, isFetching, isError, error, refetch } = useGetReportQuery(range, { skip: view !== 'sales' });
  const applyPreset = (days) => {
    const r = { from: daysAgo(days - 1), to: iso(new Date()) };
    setDraft(r);
    setRange(r);
  };
  const download = (url) => {
    window.location.href = url;
  };

  return (
    <>
      <PageHeader
        title="Reports"
        description="Sales, product and campaign performance for any date range. Revenue excludes cancelled and unpaid orders."
        actions={
          <div className="flex flex-wrap gap-2">
            {can('inventory.view') && <Button variant="outline" size="sm" icon={Download} onClick={() => download(reportCsvUrl('inventory'))}>Inventory CSV</Button>}
            {can('customers.manage') && <Button variant="outline" size="sm" icon={Download} onClick={() => download(reportCsvUrl('customers'))}>Customers CSV</Button>}
          </div>
        }
      />
      <Tabs className="mb-4" value={view} onChange={setView} tabs={[{ value: 'sales', label: 'Sales' }, { value: 'products', label: 'Products' }, { value: 'coupons', label: 'Coupons & campaigns' }]} />
      <Card className="mb-6 flex flex-col gap-4 p-4 lg:flex-row lg:items-end">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Button key={p.days} size="sm" variant={range.from === daysAgo(p.days - 1) && range.to === iso(new Date()) ? 'secondary' : 'ghost'} onClick={() => applyPreset(p.days)}>{p.label}</Button>
          ))}
        </div>
        <form
          className="flex flex-wrap items-end gap-3 lg:ml-auto"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid) setRange(draft);
          }}
        >
          <Field label="From"><Input type="date" value={draft.from} max={draft.to} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} /></Field>
          <Field label="To"><Input type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} /></Field>
          <Button type="submit" variant="outline" disabled={invalid}>Apply</Button>
        </form>
      </Card>

      {view === 'products' && <ProductReport range={range} onDownload={download} />}
      {view === 'coupons' && <CouponReport range={range} onDownload={download} />}
      {view !== 'sales' ? null : isError ? <ErrorState error={error} onRetry={refetch} /> : isLoading || !data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-60')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">{formatDate(range.from)} – {formatDate(range.to)}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" icon={Download} onClick={() => download(ordersCsvUrl(range))} disabled={!data.summary.orders}>Orders CSV</Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard label="Net revenue" value={formatPrice(data.summary.revenue)} icon={IndianRupee} />
            <StatCard label="Orders" value={formatNumber(data.summary.orders)} hint={`${data.summary.cancelled} cancelled`} icon={ShoppingBag} tone="clay" />
            <StatCard label="Units sold" value={formatNumber(data.summary.units)} icon={Package} />
            <StatCard label="Discounts given" value={formatPrice(data.summary.discounts)} icon={Percent} tone="clay" />
            <StatCard label="Shipping collected" value={formatPrice(data.summary.shipping)} icon={Truck} />
            <StatCard label="Refunded" value={formatPrice(data.summary.refunded)} icon={XCircle} tone="warn" />
            <StatCard label="Cancellation rate" value={`${data.summary.orders ? Math.round((data.summary.cancelled / data.summary.orders) * 100) : 0}%`} icon={XCircle} tone="warn" />
          </div>
          {data.summary.orders === 0 ? <EmptyState title="No orders in this range" description="Try a wider date range." className="card" /> : (
            <>
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <Card><CardHeader title="Revenue" /><div className="p-4"><RevenueChart data={data.series} /></div></Card>
                <Card><CardHeader title="Orders" /><div className="p-4"><OrdersBarChart data={data.series} height={260} /></div></Card>
              </div>
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <Card><CardHeader title="Revenue by category" /><div className="p-4"><BreakdownBars data={data.byCategory.map((c) => ({ name: c.name, value: c.revenue }))} /></div></Card>
                <Card><CardHeader title="Revenue by payment method" /><div className="p-4"><BreakdownBars data={data.byPayment.map((p) => ({ name: p.method, value: p.revenue }))} /></div></Card>
              </div>
              <Card>
                <CardHeader title="Top products" description="Units and revenue in this range. See the Products tab for returns, stock and products that didn't sell." />
                <div className="scrollbar-thin relative overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="bg-sunken/60 text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="px-5 py-2.5 font-medium">Product</th><th className="px-5 py-2.5 text-right font-medium">Units</th><th className="px-5 py-2.5 text-right font-medium">Revenue</th><th className="px-5 py-2.5 text-right font-medium">Share</th></tr></thead>
                    <tbody className="divide-y divide-line">
                      {data.byProduct.map((p) => (
                        <tr key={p.name}><td className="px-5 py-2.5">{p.name}</td><td className="px-5 py-2.5 text-right tabular-nums">{p.units}</td><td className="px-5 py-2.5 text-right tabular-nums">{formatPrice(p.revenue)}</td><td className="px-5 py-2.5 text-right tabular-nums text-ink-muted">{Math.round((p.revenue / data.summary.revenue) * 100)}%</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}
    </>
  );
}

function ReportTable({ columns, rows, empty }) {
  if (!rows.length) return <EmptyState title={empty} className="py-10" />;
  return (
    <div className="scrollbar-thin relative overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-sunken/60 text-left text-xs uppercase tracking-wide text-ink-muted">
          <tr>{columns.map((c) => <th key={c.label} className={cn('px-4 py-2.5 font-medium', c.num && 'text-right')}>{c.label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={r.key || i}>{columns.map((c) => <td key={c.label} className={cn('px-4 py-2.5', c.num && 'text-right tabular-nums')}>{c.render(r)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductReport({ range, onDownload }) {
  const { data, isLoading, isFetching, isError, error, refetch } = useGetProductReportQuery(range);
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading) return <Skeleton className="h-80 w-full" />;
  const totalUnits = data.items.reduce((s, r) => s + r.units, 0);
  return (
    <Card className={cn('transition-opacity', isFetching && 'opacity-60')}>
      <CardHeader
        title="Product performance"
        description={`${formatNumber(totalUnits)} units sold · ${data.notSelling} active variant${data.notSelling === 1 ? '' : 's'} with no sales in this range`}
        action={<Button variant="outline" size="sm" icon={Download} onClick={() => onDownload(reportCsvUrl('products', range))}>CSV</Button>}
      />
      <ReportTable
        empty="No products yet"
        rows={data.items.map((r) => ({ ...r, key: r.sku }))}
        columns={[
          { label: 'Product', render: (r) => <span><span className="font-medium">{r.name}</span><span className="block text-xs text-ink-muted">{r.variant} · {r.sku}</span></span> },
          { label: 'Status', render: (r) => <Badge tone={r.status === 'active' ? 'success' : 'neutral'}>{r.status}</Badge> },
          { label: 'Units', num: true, render: (r) => formatNumber(r.units) },
          { label: 'Orders', num: true, render: (r) => formatNumber(r.orders) },
          { label: 'Revenue', num: true, render: (r) => formatPrice(r.revenue) },
          { label: 'Returned', num: true, render: (r) => (r.returned ? `${r.returned} (${r.returnRate}%)` : '—') },
          { label: 'Stock now', num: true, render: (r) => <span className={cn(r.stock === 0 && 'text-danger-fg')}>{formatNumber(r.stock)}</span> },
        ]}
      />
    </Card>
  );
}

function CouponReport({ range, onDownload }) {
  const { data, isLoading, isFetching, isError, error, refetch } = useGetCouponReportQuery(range);
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading) return <Skeleton className="h-80 w-full" />;
  const used = data.filter((c) => c.orders);
  return (
    <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-60')}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Orders with a code" value={formatNumber(used.reduce((s, c) => s + c.orders, 0))} icon={ShoppingBag} />
        <StatCard label="Discount given" value={formatPrice(used.reduce((s, c) => s + c.discount, 0))} icon={Percent} tone="clay" />
        <StatCard label="Revenue from coupon orders" value={formatPrice(used.reduce((s, c) => s + c.revenue, 0))} icon={IndianRupee} />
      </div>
      <Card>
        <CardHeader title="Coupon performance" description="Manage codes in Marketing → Coupons." action={<Button variant="outline" size="sm" icon={Download} onClick={() => onDownload(reportCsvUrl('coupons', range))}>CSV</Button>} />
        <ReportTable
          empty="No coupons yet"
          rows={data.map((c) => ({ ...c, key: c.code }))}
          columns={[
            { label: 'Code', render: (c) => <span><span className="font-mono font-medium">{c.code}</span><span className="block text-xs text-ink-muted">{c.description}</span></span> },
            { label: 'Status', render: (c) => <Badge tone={c.active ? 'success' : 'neutral'}>{c.active ? 'Active' : 'Paused'}</Badge> },
            { label: 'Orders', num: true, render: (c) => formatNumber(c.orders) },
            { label: 'Customers', num: true, render: (c) => formatNumber(c.customers) },
            { label: 'Discount', num: true, render: (c) => formatPrice(c.discount) },
            { label: 'Revenue', num: true, render: (c) => formatPrice(c.revenue) },
            { label: 'Avg order', num: true, render: (c) => (c.orders ? formatPrice(c.avgOrder) : '—') },
            { label: 'Used / limit', num: true, render: (c) => `${c.usedAllTime} / ${c.usageLimit ?? '∞'}` },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */
function useSectionForm(schema, values) {
  const form = useForm({ resolver: zodResolver(schema) });
  const { reset } = form;
  useEffect(() => {
    if (values) reset(values);
  }, [values, reset]);
  return form;
}

const couriersForm = z.object({ couriers: z.array(courierSchema).min(1, 'Keep at least one courier') });

function CouriersCard({ couriers, onSave, saving }) {
  const form = useForm({ resolver: zodResolver(couriersForm), values: { couriers } });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'couriers' });
  const errs = form.formState.errors.couriers || [];
  return (
    <Card as="form" noValidate onSubmit={form.handleSubmit(async (v) => { if (await onSave(v.couriers)) form.reset(v); })}>
      <CardHeader
        title="Couriers"
        description="Offered when dispatching an order. Add your courier's tracking link with {tracking} where the tracking number goes, and customers get a one-tap “Track shipment” button. Without a link they see the number to copy."
      />
      <ul className="divide-y divide-line">
        {fields.map((f, i) => (
          <li key={f.id} className="grid grid-cols-1 gap-3 px-5 py-3 sm:grid-cols-[180px_1fr_auto] sm:items-start">
            <Field label="Name" error={errs[i]?.name?.message}><Input {...form.register(`couriers.${i}.name`)} /></Field>
            <Field label="Tracking link" error={errs[i]?.trackingUrl?.message}><Input placeholder="https://courier.example/track/{tracking}" {...form.register(`couriers.${i}.trackingUrl`)} /></Field>
            <Button type="button" variant="ghost" size="sm" icon={Trash2} className="sm:mt-6" onClick={() => remove(i)} disabled={fields.length === 1} aria-label={`Remove ${f.name || 'courier'}`} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
        <Button type="submit" loading={saving} disabled={!form.formState.isDirty}>Save couriers</Button>
        <Button type="button" variant="ghost" icon={Plus} onClick={() => append({ name: '', trackingUrl: '' })} disabled={fields.length >= 20}>Add courier</Button>
      </div>
    </Card>
  );
}

function SaveBar({ form, loading }) {
  return (
    <div className="flex gap-2 border-t border-line px-5 py-3">
      <Button type="submit" loading={loading} disabled={!form.formState.isDirty}>Save changes</Button>
      {form.formState.isDirty && <Button variant="ghost" onClick={() => form.reset()}>Discard</Button>}
    </div>
  );
}

export function SettingsPage() {
  useDocumentTitle('Settings');
  const toast = useToast();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') || 'business');
  const linkedTab = params.get('tab');
  useEffect(() => {
    if (linkedTab) setTab(linkedTab); // "Open settings" links from the setup checklist
  }, [linkedTab]);
  const { data, isLoading, isError, error, refetch } = useGetSettingsQuery();
  const [save, { isLoading: saving }] = useSaveSettingsMutation();
  const business = useSectionForm(businessSettingsSchema, data?.business);
  const shipping = useSectionForm(shippingSettingsSchema, data?.shipping);
  const payment = useSectionForm(paymentSettingsSchema, data?.payment);
  const returns = useSectionForm(returnsSettingsSchema, data?.returns);
  const tax = useSectionForm(taxSettingsSchema, data?.tax);
  const authValues = useMemo(() => data?.auth && { googleClientId: data.auth.googleClientId || '' }, [data?.auth]);
  const auth = useSectionForm(authSettingsSchema, authValues);
  const submit = useCallback((section, form) => form.handleSubmit(async (values) => {
    if (await toast.run(save({ section, values }), 'Settings saved')) form.reset(values);
  }), [save, toast]);

  if (isLoading) return <Skeleton className="h-[500px] w-full" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  const be = business.formState.errors;
  const se = shipping.formState.errors;
  const pe = payment.formState.errors;
  const re = returns.formState.errors;
  const te = tax.formState.errors;
  const rate = Number(tax.watch('defaultRate') || 0);

  return (
    <>
      <PageHeader title="Settings" description="Business details, shipping, tax, payments and returns." />
      <SetupChecklist className="mb-6 max-w-3xl" />
      <Tabs className="mb-6" value={tab} onChange={setTab} tabs={[{ value: 'business', label: 'Business' }, { value: 'shipping', label: 'Shipping' }, { value: 'tax', label: 'Tax' }, { value: 'payment', label: 'Payments' }, { value: 'auth', label: 'Sign-in' }, { value: 'returns', label: 'Returns' }]} />

      {tab === 'business' && (
        <Card as="form" noValidate onSubmit={submit('business', business)} className="max-w-3xl">
          <CardHeader title="Business details" description="Shown on invoices and in emails." />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Field label="Store name" error={be.storeName?.message} required><Input {...business.register('storeName')} /></Field>
            <Field label="Legal name" error={be.legalName?.message} required><Input {...business.register('legalName')} /></Field>
            <Field label="GSTIN" error={be.gstin?.message} hint="15 characters, printed on tax invoices."><Input className="uppercase" {...business.register('gstin')} /></Field>
            <Field label="Low-stock threshold" error={be.lowStockThreshold?.message} hint="Default for new SKUs."><Input inputMode="numeric" {...business.register('lowStockThreshold')} /></Field>
            <Field label="Support email" error={be.email?.message} required><Input type="email" {...business.register('email')} /></Field>
            <Field label="Support phone" error={be.phone?.message}><Input type="tel" {...business.register('phone')} /></Field>
            <Field label="Registered address" error={be.address?.message} className="sm:col-span-2" required><Input {...business.register('address')} /></Field>
            <Field label="Grievance officer" error={be.grievanceName?.message} hint="Name shown on the Contact and Terms pages (required for Indian e-commerce)."><Input {...business.register('grievanceName')} /></Field>
            <Field label="Grievance officer email" error={be.grievanceEmail?.message}><Input type="email" {...business.register('grievanceEmail')} /></Field>
            <Field label="State (place of supply)" error={be.state?.message} hint="Invoices split GST into CGST + SGST for buyers in this state, IGST for others."><Input placeholder="e.g. Tamil Nadu" {...business.register('state')} /></Field>
          </div>
          <SaveBar form={business} loading={saving} />
        </Card>
      )}

      {tab === 'shipping' && (
        <div className="max-w-3xl space-y-6">
          <Card as="form" noValidate onSubmit={submit('shipping', shipping)}>
            <CardHeader title="Rates" description="Used by the server to price every order." />
            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <Field label="Free shipping over" error={se.freeShippingThreshold?.message}><Input inputMode="numeric" prefix="₹" {...shipping.register('freeShippingThreshold')} /></Field>
              <Field label="Standard flat rate" error={se.flatRate?.message}><Input inputMode="numeric" prefix="₹" {...shipping.register('flatRate')} /></Field>
              <Field label="Express rate" error={se.expressRate?.message}><Input inputMode="numeric" prefix="₹" {...shipping.register('expressRate')} /></Field>
              <Field label="Processing time" error={se.processingDays?.message}><Input inputMode="numeric" suffix="days" {...shipping.register('processingDays')} /></Field>
            </div>
            <SaveBar form={shipping} loading={saving} />
          </Card>
          <CouriersCard couriers={data.shipping.couriers || []} onSave={(couriers) => toast.run(save({ section: 'shipping', values: { couriers } }), 'Couriers saved')} saving={saving} />
          <Card>
            <CardHeader title="Delivery zones" description="Shown to customers on the shipping page." />
            <ul className="divide-y divide-line">
              {data.shipping.zones.map((z) => (
                <li key={z.id} className="px-5 py-3">
                  <Switch
                    id={`zone-${z.id}`}
                    label={z.name}
                    description={`Delivery in ${z.etaDays} working days`}
                    checked={z.enabled}
                    onChange={(v) => toast.run(save({ section: 'shipping', values: { zones: data.shipping.zones.map((x) => ({ id: x.id, name: x.name, etaDays: x.etaDays, enabled: x.id === z.id ? v : x.enabled })) } }), `${z.name} ${v ? 'enabled' : 'disabled'}`)}
                  />
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {tab === 'tax' && (
        <Card as="form" noValidate onSubmit={submit('tax', tax)} className="max-w-3xl">
          <CardHeader title="Tax" description="Applied by the server to every new order and printed on invoices. Past orders keep the tax they were placed with." />
          <div className="space-y-4 p-5">
            <Controller control={tax.control} name="enabled" render={({ field }) => <Switch label="Charge tax" description="Turn off only if you are not GST-registered." checked={!!field.value} onChange={field.onChange} />} />
            <Controller
              control={tax.control}
              name="pricesIncludeTax"
              render={({ field }) => <Switch label="Product prices include tax" description={field.value ? `Shown prices are final; invoices show the ${tax.watch('label') || 'GST'} inside them (usual for Indian retail).` : `Tax is added at checkout on top of shown prices.`} checked={!!field.value} onChange={field.onChange} />}
            />
            <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-3">
              <Field label="Tax name" error={te.label?.message}><Input {...tax.register('label')} /></Field>
              <Field label="Default rate" error={te.defaultRate?.message} hint="Products can override this."><Input inputMode="decimal" suffix="%" {...tax.register('defaultRate')} /></Field>
              <Field label="Shipping & COD fee rate" error={te.shippingRate?.message}><Input inputMode="decimal" suffix="%" {...tax.register('shippingRate')} /></Field>
            </div>
            <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-ink-soft">
              Example: a ₹1,000 product at {rate}% {tax.watch('pricesIncludeTax') ? `includes ${formatPrice(Math.round(1000 - 1000 / (1 + rate / 100)))} tax` : `becomes ${formatPrice(Math.round(1000 * (1 + rate / 100)))} at checkout`}. Check rates and HSN codes with your accountant.
            </p>
          </div>
          <SaveBar form={tax} loading={saving} />
        </Card>
      )}

      {tab === 'payment' && (
        <div className="max-w-3xl space-y-6">
          <Card className="flex flex-wrap items-center gap-4 p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sunken"><Plug className="h-5 w-5 text-ink-muted" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Payment gateway</p>
              <p className="text-sm text-ink-muted">{data.payment.provider}</p>
              {!data.payment.webhookConfigured && <p className="mt-1 text-xs text-warning">Webhook secret not set — payments still verify at checkout, but late or retried payments rely on webhooks.</p>}
            </div>
          </Card>
          <Card as="form" noValidate onSubmit={submit('payment', payment)}>
            <CardHeader title="Methods offered at checkout" />
            <div className="space-y-4 p-5">
              <Controller control={payment.control} name="onlineEnabled" render={({ field }) => <Switch label="Online payments (Razorpay)" description="UPI, cards, net banking and wallets." checked={!!field.value} onChange={field.onChange} />} />
              <Controller
                control={payment.control}
                name="onlineMethods"
                render={({ field }) => {
                  const selected = field.value?.length ? field.value : Object.keys(ONLINE_METHODS);
                  return (
                    <fieldset className="ml-1 grid grid-cols-1 gap-2 border-l-2 border-line pl-4 sm:grid-cols-2">
                      <legend className="sr-only">Online methods listed at checkout</legend>
                      {Object.entries(ONLINE_METHODS).map(([m, info]) => (
                        <label key={m} className="flex items-start gap-2 text-sm">
                          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-gold-600" checked={selected.includes(m)} onChange={(e) => field.onChange(e.target.checked ? [...selected, m] : selected.filter((x) => x !== m))} />
                          <span><span className="font-medium">{info.label}</span><span className="block text-xs text-ink-muted">{info.description}</span></span>
                        </label>
                      ))}
                      {pe.onlineMethods && <p role="alert" className="text-xs text-danger-fg sm:col-span-2">{pe.onlineMethods.message}</p>}
                    </fieldset>
                  );
                }}
              />
              <Controller control={payment.control} name="codEnabled" render={({ field }) => <Switch label="Cash on delivery" checked={!!field.value} onChange={field.onChange} />} />
              <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2">
                <Field label="COD handling fee" error={pe.codFee?.message}><Input inputMode="numeric" prefix="₹" {...payment.register('codFee')} /></Field>
                <Field label="COD maximum order" error={pe.codMaxOrder?.message}><Input inputMode="numeric" prefix="₹" {...payment.register('codMaxOrder')} /></Field>
              </div>
              <p className="text-xs text-ink-muted">API keys and webhook secrets are server environment variables — they are never entered or shown in the browser.</p>
            </div>
            <SaveBar form={payment} loading={saving} />
          </Card>
        </div>
      )}

      {tab === 'auth' && (
        <Card as="form" noValidate onSubmit={submit('auth', auth)} className="max-w-3xl">
          <CardHeader title="Sign in with Google" description="Customers can sign in or create an account with Google on the website and apps. Staff always use email and password." />
          <div className="space-y-4 p-5">
            {data.auth?.googleClientIdFromEnv ? (
              <p className="rounded-lg bg-success-soft px-4 py-3 text-sm text-success-fg">Enabled from the server environment (GOOGLE_CLIENT_ID): <span className="font-mono text-xs">{data.auth.googleClientIdFromEnv}</span>. The server value takes priority over this field.</p>
            ) : null}
            <Field label="Google Web client ID" error={auth.formState.errors.googleClientId?.message} hint="From Google Cloud → APIs & Services → Credentials → OAuth client (Web application). A public identifier, not a secret. Add your website addresses as Authorized JavaScript origins there. Leave empty to hide the button.">
              <Input placeholder="1234567890-abc123.apps.googleusercontent.com" spellCheck={false} autoComplete="off" {...auth.register('googleClientId')} />
            </Field>
            <p className="text-xs text-ink-muted">The Android app picks this up automatically. iOS builds also need the iOS client ID at build time (EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID). See docs/GOOGLE_SIGN_IN.md.</p>
          </div>
          <SaveBar form={auth} loading={saving} />
        </Card>
      )}

      {tab === 'returns' && (
        <Card as="form" noValidate onSubmit={submit('returns', returns)} className="max-w-3xl">
          <CardHeader title="Returns" description="Customers can request returns for delivered orders within this window." />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Field label="Return window" error={re.windowDays?.message}><Input inputMode="numeric" suffix="days" {...returns.register('windowDays')} /></Field>
          </div>
          <SaveBar form={returns} loading={saving} />
        </Card>
      )}
      <p className="mt-6 text-xs text-ink-muted">Transactional email: {data.email.configured ? 'SMTP configured.' : 'SMTP not configured — emails are logged on the server instead of being sent.'}</p>
    </>
  );
}
