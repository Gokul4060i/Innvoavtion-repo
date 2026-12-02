import { useDispatch, useSelector } from 'react-redux';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X, Inbox, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { dismissToast } from '@/app/toastSlice';
import { Button } from './Button';
import { cn } from '@/utils/format';

export function Skeleton({ className }) {
  return <div className={cn('relative overflow-hidden rounded-md bg-sunken', className)} aria-hidden>
    <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/[0.06] to-transparent [animation:shimmer_1.4s_infinite]" />
  </div>;
}

export function SkeletonRows({ rows = 5, className }) {
  return (
    <div className={cn('space-y-3', className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}
    </div>
  );
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div role="status" className="flex items-center justify-center py-16 text-ink-muted">
      <RefreshCw className="h-5 w-5 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-gold-50 text-gold-600 ring-1 ring-inset ring-gold-200">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <h3 className="display text-xl font-medium">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', error, onRetry, className }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger-fg">
        <AlertCircle className="h-5 w-5" aria-hidden />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">{error?.data?.message || error?.message || 'Please try again.'}</p>
      {onRetry && <Button className="mt-5" variant="outline" icon={RefreshCw} onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** Inline callout for context the reader should notice (policies, workflow hints). */
export function Notice({ children, className }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-2.5 rounded-lg border border-gold-300/60 bg-gold-50 px-4 py-3 text-sm text-gold-800', className)}>
      <Info className="h-4 w-4 shrink-0 text-gold-600" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

const TOAST_ICON = { success: CheckCircle2, error: AlertCircle, info: Info };
const TOAST_TONE = { success: 'text-success-fg', error: 'text-danger-fg', info: 'text-info' };

function ToastItem({ toast }) {
  const dispatch = useDispatch();
  useEffect(() => {
    const t = setTimeout(() => dispatch(dismissToast(toast.id)), toast.tone === 'error' ? 6500 : 4000);
    return () => clearTimeout(t);
  }, [dispatch, toast]);
  const Icon = TOAST_ICON[toast.tone];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.18 }}
      className="pointer-events-auto flex w-full gap-3 rounded-lg border border-line border-l-2 border-l-gold bg-surface p-3.5 shadow-[var(--shadow-pop)]"
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', TOAST_TONE[toast.tone])} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-sm text-ink-muted">{toast.description}</p>}
      </div>
      <button type="button" onClick={() => dispatch(dismissToast(toast.id))} className="h-6 w-6 shrink-0 rounded text-ink-muted hover:text-ink" aria-label="Dismiss notification">
        <X className="mx-auto h-4 w-4" />
      </button>
    </motion.div>
  );
}

export function Toaster() {
  const toasts = useSelector((s) => s.toast);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:w-96 sm:items-end">
      <AnimatePresence initial={false}>
        {toasts.map((t) => <ToastItem key={t.id} toast={t} />)}
      </AnimatePresence>
    </div>
  );
}
