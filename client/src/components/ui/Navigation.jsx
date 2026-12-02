import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/utils/format';

function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) out.push('…');
  for (let i = start; i <= end; i++) out.push(i);
  if (end < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

export function Pagination({ page, pages, onChange, className }) {
  if (pages <= 1) return null;
  const btn = 'inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-sm tabular-nums transition-colors';
  return (
    <nav aria-label="Pagination" className={cn('flex items-center justify-center gap-1', className)}>
      <button type="button" className={cn(btn, 'text-ink-soft hover:text-gold-600 disabled:opacity-40')} onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
        <ChevronLeft className="h-4 w-4" />
      </button>
      {pageList(page, pages).map((p, i) =>
        p === '…' ? (
          <span key={`e${i}`} className="px-1 text-ink-muted">…</span>
        ) : (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            aria-current={p === page ? 'page' : undefined}
            className={cn(btn, p === page ? 'bg-gold font-semibold text-on-gold' : 'text-ink-soft ring-1 ring-inset ring-transparent hover:text-gold-600 hover:ring-gold-300')}
          >
            {p}
          </button>
        ),
      )}
      <button type="button" className={cn(btn, 'text-ink-soft hover:text-gold-600 disabled:opacity-40')} onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Next page">
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}

/** Accessible tabs; arrow keys move between tabs. */
export function Tabs({ tabs, value, onChange, className }) {
  const onKey = (e, i) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    onChange(next.value);
    e.currentTarget.parentElement.querySelector(`[data-tab="${next.value}"]`)?.focus();
  };
  return (
    <div role="tablist" className={cn('scrollbar-thin -mb-px flex gap-1 overflow-x-auto border-b border-line', className)}>
      {tabs.map((t, i) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          data-tab={t.value}
          aria-selected={value === t.value}
          tabIndex={value === t.value ? 0 : -1}
          onKeyDown={(e) => onKey(e, i)}
          onClick={() => onChange(t.value)}
          className={cn(
            'inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
            value === t.value ? 'border-gold text-gold-600' : 'border-transparent text-ink-muted hover:text-ink',
          )}
        >
          {t.label}
          {t.count != null && <span className="rounded-full bg-sunken px-1.5 text-xs text-ink-soft">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Breadcrumbs({ items, className }) {
  return (
    <nav aria-label="Breadcrumb" className={cn('text-sm text-ink-muted', className)}>
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
            {it.to ? <Link to={it.to} className="transition-colors hover:text-gold-600">{it.label}</Link> : <span aria-current="page" className="text-ink-soft">{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
