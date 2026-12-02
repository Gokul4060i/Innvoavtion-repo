import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { IndianRupee, ShoppingBag, Users, Boxes, AlertTriangle, MessageSquareText, Undo2, ArrowRight } from 'lucide-react';
import { PageHeader, StatCard, Card, CardHeader, StatusBadge, Skeleton, ErrorState, Select, Button } from '@/components/ui';
import { RevenueChart, BreakdownBars } from '@/components/dashboard/charts';
import { useGetDashboardStatsQuery } from '@/features/reports/reportsApi';
import { useAuth, filterNav } from '@/features/auth/permissions';
import { adminNav } from '@/routes/navigation';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { formatPrice, formatNumber, timeAgo, titleCase } from '@/utils/format';
import { SetupChecklist } from '@/components/dashboard/SetupChecklist';

/** /admin lands on the overview if allowed, otherwise on the first module the role can open. */
export function AdminHomeRedirect() {
  const { user, can } = useAuth();
  if (can('dashboard.view')) return <OverviewPage />;
  const first = filterNav(adminNav, user).flatMap((i) => i.children || [i])[0];
  return first ? <Navigate to={first.to} replace /> : <p className="text-sm text-ink-muted">Your role has no admin modules assigned.</p>;
}

export function OverviewPage() {
  useDocumentTitle('Admin overview');
  const [days, setDays] = useState(30);
  const { can } = useAuth();
  const { data, isLoading, isError, error, refetch } = useGetDashboardStatsQuery({ days });

  return (
    <>
      <PageHeader
        title="Overview"
        description="How the store is doing. Revenue counts confirmed orders only."
        actions={
          <Select aria-label="Date range" className="w-40" value={days} onChange={(e) => setDays(Number(e.target.value))} options={[{ value: 7, label: 'Last 7 days' }, { value: 30, label: 'Last 30 days' }, { value: 90, label: 'Last 90 days' }]} />
        }
      />
      {isError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}<Skeleton className="h-80 sm:col-span-2 xl:col-span-3" /><Skeleton className="h-80" /></div>
      ) : (
        <div className="space-y-6">
          {can('settings.manage') && <SetupChecklist />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Revenue" value={formatPrice(data.kpis.revenue.value)} change={data.kpis.revenue.change} hint={`vs previous ${days} days`} icon={IndianRupee} />
            <StatCard label="Orders" value={formatNumber(data.kpis.orders.value)} change={data.kpis.orders.change} hint={`AOV ${formatPrice(data.kpis.aov.value)}`} icon={ShoppingBag} tone="clay" />
            <StatCard label="Customers" value={formatNumber(data.kpis.customers.value)} hint={`${data.kpis.customers.newInRange} new in range`} icon={Users} />
            <StatCard label="Units in stock" value={formatNumber(data.kpis.inventory.units)} hint={`${data.kpis.inventory.low} low · ${data.kpis.inventory.out} out`} icon={Boxes} tone={data.kpis.inventory.out ? 'warn' : 'gold'} />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="Revenue" description={`Daily, last ${days} days`} />
              <div className="p-4"><RevenueChart data={data.series} /></div>
            </Card>
            <Card>
              <CardHeader title="Needs attention" />
              <ul className="divide-y divide-line">
                {[
                  { icon: ShoppingBag, label: 'Orders to process', n: data.statusCounts.filter((s) => ['pending', 'processing'].includes(s.status)).reduce((a, s) => a + s.count, 0), to: '/admin/orders', perm: 'orders.view' },
                  { icon: AlertTriangle, label: 'SKUs low or out of stock', n: data.kpis.inventory.low + data.kpis.inventory.out, to: '/admin/inventory', perm: 'inventory.view' },
                  { icon: MessageSquareText, label: 'Reviews awaiting moderation', n: data.pendingReviews, to: '/admin/reviews', perm: 'reviews.moderate' },
                  { icon: Undo2, label: 'Open returns', n: data.openReturns, to: '/admin/orders', perm: 'returns.manage' },
                ].filter((x) => can(x.perm)).map((x) => (
                  <li key={x.label}>
                    <Link to={x.to} className="flex items-center gap-3 px-5 py-3.5 text-sm hover:bg-sunken/50">
                      <x.icon className="h-4 w-4 text-ink-muted" />
                      <span className="flex-1">{x.label}</span>
                      <span className={x.n ? 'rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning' : 'text-xs text-ink-muted'}>{x.n}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="border-t border-line p-4">
                <p className="mb-3 text-xs font-medium uppercase tracking-wide text-ink-muted">Orders by status</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.statusCounts.map((s) => <span key={s.status} className="rounded-md bg-sunken px-2 py-1 text-xs">{titleCase(s.status)} <strong>{s.count}</strong></span>)}
                </div>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="Recent orders" action={can('orders.view') && <Button variant="link" to="/admin/orders" iconRight={ArrowRight}>All orders</Button>} />
              <div className="scrollbar-thin relative overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="px-5 py-2.5 font-medium">Order</th><th className="px-5 py-2.5 font-medium">Customer</th><th className="px-5 py-2.5 font-medium">Status</th><th className="px-5 py-2.5 text-right font-medium">Total</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {data.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-5 py-3">{can('orders.view') ? <Link to={`/admin/orders/${o.id}`} className="font-medium hover:text-gold-600">{o.number}</Link> : o.number}<p className="text-xs text-ink-muted">{timeAgo(o.placedAt)}</p></td>
                        <td className="px-5 py-3">{o.customerName}</td>
                        <td className="px-5 py-3"><StatusBadge status={o.status} /></td>
                        <td className="px-5 py-3 text-right tabular-nums">{formatPrice(o.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <CardHeader title="Top products" description="By revenue in range" />
              <div className="p-4">
                {data.topProducts.length ? <BreakdownBars data={data.topProducts.map((p) => ({ name: p.name.length > 18 ? p.name.slice(0, 17) + '…' : p.name, value: p.revenue }))} /> : <p className="py-10 text-center text-sm text-ink-muted">No sales in this range.</p>}
              </div>
              {data.lowStock.length > 0 && (
                <div className="border-t border-line p-4">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Low stock</p>
                  <ul className="space-y-1.5 text-sm">
                    {data.lowStock.slice(0, 4).map((v) => (
                      <li key={v.id} className="flex justify-between gap-2"><span className="truncate">{v.productName} <span className="text-ink-muted">· {v.label}</span></span><StatusBadge status={v.stock === 0 ? 'out' : 'low'} /></li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
