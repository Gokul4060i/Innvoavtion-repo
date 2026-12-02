import { Star, Minus, Plus, TrendingUp, TrendingDown } from 'lucide-react';
import { cn, formatPrice, initials } from '@/utils/format';

export function Card({ className, children, as: Tag = 'div', ...props }) {
  return <Tag className={cn('card', className)} {...props}>{children}</Tag>;
}

export function CardHeader({ title, description, action, className }) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4', className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold tracking-wide text-ink">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions, children, className }) {
  return (
    <div className={cn('mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {children}
        <h1 className="display text-2xl font-medium text-ink sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, change, hint, icon: Icon, tone = 'gold' }) {
  const up = change != null && change >= 0;
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-ink-muted">{label}</p>
        {Icon && (
          <span className={cn('flex h-9 w-9 items-center justify-center rounded-full', tone === 'warn' ? 'bg-warning-soft text-warning' : 'bg-gold-50 text-gold-600 ring-1 ring-inset ring-gold-200')}>
            <Icon className="h-4 w-4" aria-hidden />
          </span>
        )}
      </div>
      <p className="display mt-3 text-[1.75rem] font-medium text-ink tabular-nums">{value}</p>
      <div className="mt-1 flex items-center gap-2 text-xs">
        {change != null && (
          <span className={cn('inline-flex items-center gap-0.5 font-medium', up ? 'text-success-fg' : 'text-danger-fg')}>
            {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {up ? '+' : ''}{change}%
          </span>
        )}
        {hint && <span className="text-ink-muted">{hint}</span>}
      </div>
    </Card>
  );
}

export function Rating({ value = 0, count, size = 'sm', className }) {
  const px = size === 'lg' ? 'h-5 w-5' : size === 'xs' ? 'h-3 w-3' : 'h-4 w-4';
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className="flex" role="img" aria-label={`Rated ${value} out of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={cn(px, i <= Math.round(value) ? 'fill-gold text-gold-600' : 'fill-line-strong text-line-strong')} aria-hidden />
        ))}
      </span>
      {count != null && <span className="text-xs text-ink-muted">({count})</span>}
    </span>
  );
}

export function RatingInput({ value, onChange, invalid, id }) {
  return (
    <div id={id} role="radiogroup" aria-label="Rating" aria-invalid={invalid || undefined} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} star${i > 1 ? 's' : ''}`}
          onClick={() => onChange(i)}
          className="rounded p-0.5"
        >
          <Star className={cn('h-7 w-7 transition-colors', i <= value ? 'fill-gold text-gold-600' : 'fill-sunken text-line-strong hover:text-gold-400')} />
        </button>
      ))}
    </div>
  );
}

export function Price({ value, compareAt, className, size = 'md' }) {
  const onSale = compareAt && compareAt > value;
  return (
    <span className={cn('inline-flex items-baseline gap-2', className)}>
      <span className={cn('font-semibold tabular-nums text-gold-600', size === 'lg' ? 'text-[1.75rem] tracking-tight' : 'text-base')}>{formatPrice(value)}</span>
      {onSale && <span className="text-sm text-ink-muted line-through tabular-nums">{formatPrice(compareAt)}</span>}
      {onSale && size === 'lg' && <span className="rounded-full bg-gold-50 px-2 py-0.5 text-xs font-semibold tracking-wide text-gold-700 ring-1 ring-inset ring-gold-300">Save {Math.round(((compareAt - value) / compareAt) * 100)}%</span>}
    </span>
  );
}

export function QuantityStepper({ value, onChange, min = 1, max = 20, size = 'md', label = 'Quantity' }) {
  const h = size === 'sm' ? 'h-8' : 'h-10';
  return (
    <div className={cn('inline-flex items-center rounded-md border border-line-strong bg-sunken', h)} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} className={cn('flex w-9 items-center justify-center text-ink-soft transition-colors hover:text-gold-600 disabled:opacity-30', h)} aria-label="Decrease quantity">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-8 text-center text-sm font-medium tabular-nums" aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} className={cn('flex w-9 items-center justify-center text-ink-soft transition-colors hover:text-gold-600 disabled:opacity-30', h)} aria-label="Increase quantity">
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function Avatar({ name, size = 'md', className }) {
  const s = size === 'sm' ? 'h-7 w-7 text-[11px]' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-9 w-9 text-xs';
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-gold-50 font-semibold text-gold-600 ring-1 ring-inset ring-gold-300', s, className)} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function DescriptionList({ items, className }) {
  return (
    <dl className={cn('divide-y divide-line', className)}>
      {items.map((it) => (
        <div key={it.label} className="flex justify-between gap-4 py-2.5 text-sm">
          <dt className="text-ink-muted">{it.label}</dt>
          <dd className="text-right font-medium text-ink">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
