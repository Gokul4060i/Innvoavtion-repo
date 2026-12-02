import { cn, titleCase } from '@/utils/format';

const TONES = {
  neutral: 'bg-sunken text-ink-soft ring-line',
  success: 'bg-success-soft text-success-fg ring-success/30',
  warning: 'bg-warning-soft text-warning ring-warning/30',
  danger: 'bg-danger-soft text-danger-fg ring-danger/30',
  info: 'bg-info-soft text-info ring-info/30',
  brand: 'bg-gold-50 text-gold-700 ring-gold-300',
  // Solid gold tag (sale / promo).
  accent: 'bg-gold text-on-gold ring-gold',
  // Ivory tag for overlays on imagery.
  ivory: 'bg-ivory text-onyx ring-ivory',
  // Dark tag for overlays on imagery, the same in both themes.
  dark: 'bg-onyx/85 text-white ring-white/10',
};

export function Badge({ tone = 'neutral', dot = false, className, children }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset', TONES[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/** One mapping for every status string used across the app. */
const STATUS_TONES = {
  // orders
  pending: 'warning', processing: 'info', packed: 'brand', shipped: 'info', delivered: 'success', cancelled: 'neutral', returned: 'brand',
  // payment
  paid: 'success', refunded: 'brand', failed: 'danger',
  // generic
  active: 'success', inactive: 'neutral', draft: 'neutral', archived: 'neutral', blocked: 'danger', expired: 'neutral', scheduled: 'info',
  // reviews / returns
  approved: 'success', rejected: 'danger', requested: 'warning', received: 'info',
  // tasks / tickets
  todo: 'neutral', in_progress: 'info', done: 'success', open: 'warning', resolved: 'success',
  // stock
  ok: 'success', low: 'warning', out: 'danger',
  // priority
  high: 'danger', normal: 'neutral',
};
const STATUS_LABELS = { in_progress: 'In progress', todo: 'To do', ok: 'In stock', low: 'Low stock', out: 'Out of stock' };

export function StatusBadge({ status, className }) {
  if (!status) return null;
  return (
    <Badge tone={STATUS_TONES[status] || 'neutral'} dot className={className}>
      {STATUS_LABELS[status] || titleCase(status)}
    </Badge>
  );
}

export function MockBadge({ className, children = 'Mock data' }) {
  return (
    <Badge tone="brand" className={className}>
      {children}
    </Badge>
  );
}
