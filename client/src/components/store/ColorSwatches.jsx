import { Check } from 'lucide-react';
import { COLOR_OPTION, colorHex } from '@brightnest/shared';
import { cn } from '@/utils/format';

/** True when a colour is light enough that dark marks read better on it. */
function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
}

/** Read-only swatches of the colours a product comes in (set in Admin → Products → Colours). */
export function ColorSwatches({ colors, className }) {
  if (!colors?.length) return null;
  return (
    <ul className={cn('flex flex-wrap gap-3', className)}>
      {colors.map((c) => (
        <li key={c.name} className="group relative">
          <span
            className="block h-8 w-8 rounded-full shadow-[inset_0_0_0_1px_var(--color-line-strong)] ring-1 ring-line-strong ring-offset-2 ring-offset-canvas transition duration-300 group-hover:ring-gold"
            style={{ background: c.hex }}
            aria-hidden
          />
          <span className="sr-only">{c.name}</span>
          {/* Name on hover, like a jeweller's tag. */}
          <span className="pointer-events-none absolute -top-9 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-sm border border-gold/30 bg-ink px-2 py-1 text-[11px] text-canvas opacity-0 transition-opacity duration-200 group-hover:opacity-100" aria-hidden>
            {c.name}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Selectable colour swatches for the product page (the variant option "Colour").
 * A radio group: click or use the arrow keys. Sold-out colours stay selectable (so the shopper sees
 * "Sold out") but are struck through. The colour's name shows on hover and in the legend.
 */
export function ColorPicker({ product, picker }) {
  const values = picker.values(COLOR_OPTION);
  const current = picker.selected[COLOR_OPTION];
  const move = (e, i) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = values[(i + step + values.length) % values.length];
    picker.choose(COLOR_OPTION, next);
    e.currentTarget.parentElement?.querySelector(`[data-color="${CSS.escape(next)}"]`)?.focus();
  };
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium">
        {COLOR_OPTION}: <span className="font-normal text-ink-soft">{current}</span>
        {current && !picker.isAvailable(COLOR_OPTION, current) && <span className="ml-2 text-xs font-normal text-danger-fg">Sold out</span>}
      </legend>
      <div role="radiogroup" aria-label={`Choose a ${COLOR_OPTION.toLowerCase()}`} className="flex flex-wrap gap-3.5">
        {values.map((value, i) => {
          const hex = colorHex(product, value);
          const on = current === value;
          const available = picker.isAvailable(COLOR_OPTION, value);
          const light = isLight(hex);
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${value}${available ? '' : ' (sold out)'}`}
              data-color={value}
              tabIndex={on || (!current && i === 0) ? 0 : -1}
              onClick={() => picker.choose(COLOR_OPTION, value)}
              onKeyDown={(e) => move(e, i)}
              className="group relative rounded-full focus-visible:outline-none"
            >
              <span
                className={cn(
                  // The inset edge keeps black visible on the dark page and white visible on the light one.
                  'relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full shadow-[inset_0_0_0_1px_var(--color-line-strong)] ring-offset-[3px] ring-offset-canvas transition duration-300 ease-[var(--ease-luxe)]',
                  on ? 'scale-105 ring-2 ring-gold' : 'ring-1 ring-line-strong group-hover:ring-gold-400 group-focus-visible:ring-2 group-focus-visible:ring-gold',
                )}
                style={{ background: hex }}
              >
                {on && <Check className={cn('h-4 w-4', light ? 'text-onyx' : 'text-white')} strokeWidth={2.5} aria-hidden />}
                {!available && <span className={cn('absolute h-[2px] w-[140%] -rotate-45 shadow-[0_0_0_1px_rgb(0_0_0/0.15)]', light ? 'bg-onyx/75' : 'bg-white/90')} aria-hidden />}
              </span>
              <span className="pointer-events-none absolute top-full left-1/2 z-10 mt-2 -translate-x-1/2 whitespace-nowrap rounded-sm border border-gold/30 bg-ink px-2 py-1 text-[11px] text-canvas opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden>
                {value}{available ? '' : ' · sold out'}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
