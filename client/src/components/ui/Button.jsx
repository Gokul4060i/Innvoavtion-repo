import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/format';

const VARIANTS = {
  // Gold fill, onyx text. Brightens on hover; lifts a touch with a soft gold glow.
  primary: 'bg-gold text-on-gold hover:bg-gold-hover hover:shadow-[var(--shadow-gold)] active:brightness-95 disabled:bg-gold-300 disabled:text-on-gold/70 disabled:shadow-none',
  // Transparent with a gold outline; fills gold on hover.
  secondary: 'border border-gold bg-transparent text-gold-600 hover:bg-gold hover:text-on-gold disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-gold-600',
  outline: 'border border-line-strong bg-transparent text-ink hover:border-gold hover:text-gold-600 disabled:opacity-50 disabled:hover:border-line-strong disabled:hover:text-ink',
  ghost: 'text-ink-soft hover:bg-overlay hover:text-gold-600 disabled:opacity-50',
  danger: 'bg-danger text-white hover:brightness-110 disabled:opacity-50',
  'danger-ghost': 'text-danger-fg hover:bg-danger-soft disabled:opacity-50',
  accent: 'bg-gold text-on-gold hover:bg-gold-hover hover:shadow-[var(--shadow-gold)] disabled:opacity-50',
  link: 'text-gold-600 underline-offset-4 hover:text-gold-700 hover:underline px-0 h-auto',
};
const SIZES = {
  xs: 'h-7 px-2.5 text-xs gap-1 rounded-md',
  sm: 'h-9 px-3.5 text-[13px] gap-1.5 rounded-md tracking-wide',
  md: 'h-10 px-5 text-sm gap-2 rounded-md tracking-wide',
  lg: 'h-12 px-7 text-[15px] gap-2 rounded-md tracking-wide',
  icon: 'h-9 w-9 rounded-full',
  'icon-sm': 'h-8 w-8 rounded-full',
};

export function Button({ variant = 'primary', size = 'md', loading = false, icon: Icon, iconRight: IconRight, to, href, className, children, disabled, type = 'button', ...props }) {
  const classes = cn(
    'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,color,border-color,box-shadow,filter] duration-300 ease-[var(--ease-luxe)] disabled:cursor-not-allowed select-none',
    VARIANTS[variant],
    variant !== 'link' && SIZES[size],
    className,
  );
  const content = (
    <>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon && <Icon className={size === 'xs' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden />}
      {children}
      {IconRight && <IconRight className="h-4 w-4" aria-hidden />}
    </>
  );
  if (to) return <Link to={to} className={classes} {...props}>{content}</Link>;
  if (href) return <a href={href} className={classes} {...props}>{content}</a>;
  return (
    <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {content}
    </button>
  );
}

export function IconButton({ label, icon: Icon, size = 'icon', variant = 'ghost', className, ...props }) {
  return (
    <Button variant={variant} size={size} aria-label={label} title={label} className={className} {...props}>
      <Icon className="h-[18px] w-[18px]" aria-hidden />
    </Button>
  );
}
