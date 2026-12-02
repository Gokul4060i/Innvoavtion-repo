/** Formatting with the store's locale and currency. Intl is available in browsers and in Hermes (React Native). */
export function createFormatters({ locale = 'en-IN', currency = 'INR' } = {}) {
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 });
  const num = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });

  const formatDate = (iso, opts = {}) => (iso ? new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', ...opts }) : '—');
  const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');

  return {
    formatPrice: (value) => money.format(Number(value) || 0),
    formatNumber: (value) => num.format(Number(value) || 0),
    formatCompact: (value) => compact.format(Number(value) || 0),
    formatDate,
    formatDateTime,
    timeAgo(iso) {
      if (!iso) return '';
      const diff = (Date.now() - new Date(iso).getTime()) / 1000;
      if (diff < 60) return 'just now';
      if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
      if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
      return formatDate(iso);
    },
  };
}

export const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

export const slugify = (s = '') =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const titleCase = (s = '') => s.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Percentage saved when a compare-at price is set. */
export const discountPercent = (price, compareAtPrice) => (compareAtPrice > price ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100) : 0);
