import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/utils/format';

/**
 * Dark / light switch.
 * - variant "icon": round icon button for headers (shows the mode you'll switch to).
 * - variant "segmented": labelled Dark | Light control for menus and settings.
 */
export function ThemeToggle({ variant = 'icon', className }) {
  const { theme, setTheme, toggle, isDark } = useTheme();

  if (variant === 'segmented') {
    return (
      <div role="radiogroup" aria-label="Colour theme" className={cn('inline-flex rounded-full border border-line bg-sunken p-1', className)}>
        {[
          { value: 'dark', label: 'Dark', icon: Moon },
          { value: 'light', label: 'Light', icon: Sun },
        ].map(({ value, label, icon: Icon }) => {
          const on = theme === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTheme(value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-colors duration-300',
                on ? 'bg-gold text-on-gold' : 'text-ink-muted hover:text-ink',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
            </button>
          );
        })}
      </div>
    );
  }

  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full text-ink-soft transition-colors hover:bg-overlay hover:text-gold-600', className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ y: 14, opacity: 0, rotate: -45 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -14, opacity: 0, rotate: 45 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="flex"
        >
          {isDark ? <Sun className="h-[18px] w-[18px]" aria-hidden /> : <Moon className="h-[18px] w-[18px]" aria-hidden />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
