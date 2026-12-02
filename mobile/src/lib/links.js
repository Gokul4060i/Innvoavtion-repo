/**
 * Homepage content (banners, hero buttons) is written for the website, e.g. "/shop?category=cloths"
 * or "/products/glass-cloth". Map those paths to app routes; anything else opens the shop.
 */
export function appHref(webPath = '/shop') {
  const [path, query = ''] = String(webPath).split('?');
  const product = path.match(/^\/products\/([a-z0-9-]+)$/);
  if (product) return `/product/${product[1]}`;
  if (path === '/shop') return `/shop${query ? `?${query}` : ''}`;
  if (path === '/account/orders') return '/orders';
  if (path === '/cart') return '/cart';
  return '/shop';
}

/** Only allow in-app paths as the post-sign-in destination (never another app or website). */
export const safeNext = (next) => (typeof next === 'string' && /^\/[a-z0-9/_?=&%-]*$/i.test(next) && !next.startsWith('//') ? next : '/account');
