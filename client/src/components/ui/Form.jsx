import { useId, cloneElement, isValidElement } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/utils/format';

const base =
  'block w-full rounded-md border bg-sunken text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-200 focus:outline-none focus:ring-2 focus:ring-gold/20 disabled:cursor-not-allowed disabled:opacity-60';
const tone = (invalid) => (invalid ? 'border-danger focus:border-danger focus:ring-danger/20' : 'border-line hover:border-line-strong focus:border-gold');

/** Label + control + hint/error. Wires up id, aria-invalid and aria-describedby. */
export function Field({ label, hint, error, required, className, children, id: idProp }) {
  const auto = useId();
  const id = idProp || auto;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const child = isValidElement(children)
    ? cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, invalid: !!error })
    : children;
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={id} className="block text-[13px] font-medium tracking-wide text-ink-soft">
          {label}
          {required && <span className="ml-0.5 text-danger-fg" aria-hidden>*</span>}
        </label>
      )}
      {child}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger-fg">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, invalid, prefix, suffix, ...props }) {
  if (prefix || suffix) {
    return (
      <div className={cn('flex items-stretch overflow-hidden rounded-md border bg-sunken transition-[border-color,box-shadow] duration-200 focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/20', tone(invalid), className)}>
        {prefix && <span className="flex items-center border-r border-line bg-surface px-3 text-sm text-ink-muted">{prefix}</span>}
        <input className="h-10 w-full min-w-0 bg-transparent px-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none" {...props} />
        {suffix && <span className="flex items-center border-l border-line bg-surface px-3 text-sm text-ink-muted">{suffix}</span>}
      </div>
    );
  }
  return <input className={cn(base, tone(invalid), 'h-10 px-3', className)} {...props} />;
}

export function Textarea({ className, invalid, rows = 4, ...props }) {
  return <textarea rows={rows} className={cn(base, tone(invalid), 'px-3 py-2.5 leading-relaxed', className)} {...props} />;
}

export function Select({ className, invalid, children, options, placeholder, ...props }) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(base, tone(invalid), 'h-10 appearance-none pl-3 pr-9')} {...props}>
        {placeholder && <option value="">{placeholder}</option>}
        {options ? options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>) : children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
    </div>
  );
}

export function Checkbox({ label, description, className, invalid, ...props }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm', className)}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-[#d4af37]" {...props} />
      <span>
        <span className="text-ink">{label}</span>
        {description && <span className="block text-xs text-ink-muted">{description}</span>}
      </span>
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled, id, ariaLabel }) {
  const auto = useId();
  const sid = id || auto;
  return (
    <div className="flex items-start justify-between gap-4">
      {(label || description) && (
        <label htmlFor={sid} className="cursor-pointer">
          <span className="block text-sm font-medium text-ink">{label}</span>
          {description && <span className="block text-xs text-ink-muted">{description}</span>}
        </label>
      )}
      <button
        id={sid}
        type="button"
        role="switch"
        aria-checked={!!checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
          checked ? 'bg-gold' : 'bg-line-strong',
        )}
      >
        <span className={cn('inline-block h-5 w-5 rounded-full shadow transition-transform', checked ? 'translate-x-5 bg-onyx' : 'translate-x-0.5 bg-ink-soft')} />
      </button>
    </div>
  );
}

export function RadioCard({ checked, label, description, aside, className, ...props }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
        checked ? 'border-gold bg-gold-50 ring-1 ring-gold' : 'border-line bg-surface hover:border-gold-300',
        props.disabled && 'cursor-not-allowed opacity-60 hover:border-line',
        className,
      )}
    >
      <input type="radio" className="mt-0.5 h-4 w-4 accent-[#d4af37]" checked={checked} {...props} />
      <span className="flex-1">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-ink-muted">{description}</span>}
      </span>
      {aside && <span className="text-sm font-medium text-ink">{aside}</span>}
    </label>
  );
}
