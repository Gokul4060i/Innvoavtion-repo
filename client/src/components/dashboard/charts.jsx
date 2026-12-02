import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from 'recharts';
import { formatPrice, formatCompact } from '@/utils/format';
import { useTheme } from '@/hooks/useTheme';

/** Chart palettes. Gold leads in both; the remaining series are chosen to stay distinct on the theme's surface. */
export const CHART = {
  primary: '#d4af37',
  primarySoft: '#6e5c24',
  accent: '#e5c158',
  grid: '#2f2f2f',
  axis: '#a6a6a6',
  cursor: 'rgba(212, 175, 55, 0.08)',
  label: '#d0d0d0',
  dotRing: '#111111',
  series: ['#d4af37', '#f5f1e8', '#a6a6a6', '#b8962e', '#e6d8b5', '#6b6b6b'],
};
export const CHART_LIGHT = {
  primary: '#b8962e',
  primarySoft: '#e6d39a',
  accent: '#d4af37',
  grid: '#eee8dc',
  axis: '#6b665c',
  cursor: 'rgba(184, 150, 46, 0.10)',
  label: '#3a3a3a',
  dotRing: '#ffffff',
  series: ['#d4af37', '#111111', '#8f6f12', '#6b665c', '#cfc5b0', '#3a3a3a'],
};
function useChartColors() {
  return useTheme().isDark ? CHART : CHART_LIGHT;
}

const axisFor = (C) => ({ stroke: C.axis, fontSize: 11, tickLine: false, axisLine: false });

function TooltipBox({ active, payload, label, labelFormatter, valueFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-gold/30 bg-surface px-3 py-2 text-xs shadow-[var(--shadow-pop)]">
      <p className="mb-1 font-medium text-ink">{labelFormatter ? labelFormatter(label) : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-ink-soft">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.fill }} />
          {p.name}: <span className="font-medium text-ink">{valueFormatter ? valueFormatter(p.value, p.dataKey) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

const shortDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Revenue area chart over a date series: [{ date, revenue, orders }] */
export function RevenueChart({ data, height = 260 }) {
  const C = useChartColors();
  const axisProps = axisFor(C);
  return (
    <div style={{ height }} role="img" aria-label="Revenue over time chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="rev-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.primary} stopOpacity={0.35} />
              <stop offset="100%" stopColor={C.primary} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={24} {...axisProps} />
          <YAxis tickFormatter={(v) => `₹${formatCompact(v)}`} width={52} {...axisProps} />
          <Tooltip content={<TooltipBox labelFormatter={shortDate} valueFormatter={(v, k) => (k === 'revenue' ? formatPrice(v) : v)} />} />
          <Area type="monotone" dataKey="revenue" name="Revenue" stroke={C.primary} strokeWidth={2} activeDot={{ r: 4, fill: C.accent, stroke: C.dotRing, strokeWidth: 2 }} fill="url(#rev-fill)" animationDuration={500} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function OrdersBarChart({ data, height = 220 }) {
  const C = useChartColors();
  const axisProps = axisFor(C);
  return (
    <div style={{ height }} role="img" aria-label="Orders per period chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={24} {...axisProps} />
          <YAxis allowDecimals={false} width={32} {...axisProps} />
          <Tooltip cursor={{ fill: C.cursor }} content={<TooltipBox labelFormatter={shortDate} />} />
          <Bar dataKey="orders" name="Orders" fill={C.accent} radius={[4, 4, 0, 0]} maxBarSize={28} animationDuration={500} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bars for categorical breakdowns: [{ name, value }] */
export function BreakdownBars({ data, height, valueFormatter = formatPrice, nameKey = 'name', valueKey = 'value' }) {
  const C = useChartColors();
  const axisProps = axisFor(C);
  const h = height || Math.max(140, data.length * 38);
  return (
    <div style={{ height: h }} role="img" aria-label="Breakdown chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey={nameKey} width={130} {...axisProps} tick={{ fill: C.label, fontSize: 12 }} />
          <Tooltip cursor={{ fill: C.cursor }} content={<TooltipBox valueFormatter={(v) => valueFormatter(v)} />} />
          <Bar dataKey={valueKey} name="Value" radius={[0, 4, 4, 0]} maxBarSize={22} animationDuration={500}>
            {data.map((_, i) => <Cell key={i} fill={C.series[i % C.series.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
