import { useId } from 'react';
import { Link } from 'react-router-dom';
import { BRAND, emblemBody, wordmarkBody, WORDMARK_WIDTH, WORDMARK_HEIGHT } from '@brightnest/shared';
import { config } from '@/utils/config';
import { cn } from '@/utils/format';

/* Ink follows the theme (white on dark, onyx on light) via currentColor; gold is fixed. The artwork is static, trusted markup from packages/shared/src/brand.js (one source for web, app and icons). */

/** OWNORA emblem: rounded-square ring with gold corners. */
export function LogoMark({ className, ink = 'currentColor' }) {
  const uid = `m${useId().replace(/[^a-z0-9]/gi, '')}`;
  return <svg viewBox="0 0 100 100" className={className} aria-hidden dangerouslySetInnerHTML={{ __html: emblemBody({ ink, uid }) }} />;
}

/** OWNORA wordmark: geometric capitals with the gold-footed A. */
export function LogoWordmark({ className, ink = 'currentColor' }) {
  const uid = `w${useId().replace(/[^a-z0-9]/gi, '')}`;
  return <svg viewBox={`-4 0 ${WORDMARK_WIDTH + 8} ${WORDMARK_HEIGHT}`} className={className} aria-hidden dangerouslySetInnerHTML={{ __html: wordmarkBody({ ink, uid }) }} />;
}

/**
 * Brand lockup: emblem │ wordmark, optionally with the tagline between gold rules.
 * `size`: 'sm' (sidebars), 'md' (header, default), 'lg' (footer). `light` is accepted for older call sites.
 */
// eslint-disable-next-line no-unused-vars
export function Logo({ to = '/', className, light = false, suffix, size = 'md', tagline = false }) {
  const s = {
    sm: { mark: 'h-8 w-8', word: 'h-[15px]', rule: 'h-7', gap: 'gap-2.5' },
    md: { mark: 'h-9 w-9 sm:h-10 sm:w-10', word: 'h-[17px] sm:h-[19px]', rule: 'h-8 sm:h-9', gap: 'gap-3' },
    lg: { mark: 'h-14 w-14', word: 'h-7', rule: 'h-14', gap: 'gap-4' },
  }[size];
  return (
    <Link to={to} className={cn('group inline-flex shrink-0 items-center text-ink', s.gap, className)} aria-label={`${config.storeName} home`}>
      <LogoMark className={cn(s.mark, 'shrink-0 transition-transform duration-700 ease-[var(--ease-luxe)] group-hover:rotate-90')} />
      <span className={cn('w-px shrink-0 bg-current opacity-80', s.rule)} aria-hidden />
      <span className="flex flex-col items-stretch">
        <LogoWordmark className={cn(s.word, 'w-auto')} />
        {tagline && (
          <span className="mt-2 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.3em] whitespace-nowrap text-ink" aria-hidden>
            <span className="h-px flex-1 bg-gold" />
            {BRAND.tagline}
            <span className="h-px flex-1 bg-gold" />
          </span>
        )}
      </span>
      {suffix && <span className="rounded-sm border border-gold-300 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-700">{suffix}</span>}
    </Link>
  );
}
