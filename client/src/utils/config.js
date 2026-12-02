// Central place for environment-driven configuration. Only VITE_* values reach the browser —
// never put secrets here (Razorpay secrets, DB URIs and JWT keys live on the server only).
// Each variable is read as import.meta.env.VITE_X (not via the whole import.meta.env object) so Vite
// inlines only the values used here, not every VITE_* variable (e.g. the dev-only VITE_DEV_API_TARGET).

export const config = {
  storeName: import.meta.env.VITE_STORE_NAME || 'Ownora',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'hello@brightnest.example',
  supportPhone: import.meta.env.VITE_SUPPORT_PHONE || '+91 98765 43210',
  currency: import.meta.env.VITE_CURRENCY || 'INR',
  locale: import.meta.env.VITE_LOCALE || 'en-IN',
  /** Same-origin path in development (Vite proxies it); full URL when the API is on another domain. */
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, ''),
  /** Hero background used when no image is uploaded in Marketing → Homepage content (e.g. /hero.jpg in client/public). */
  heroImage: import.meta.env.VITE_HERO_IMAGE || '',
  /** Footer social links; an icon is shown only when its URL is set. */
  social: {
    instagram: import.meta.env.VITE_INSTAGRAM_URL || '',
    facebook: import.meta.env.VITE_FACEBOOK_URL || '',
    youtube: import.meta.env.VITE_YOUTUBE_URL || '',
  },
};

/** Turn an upload path like /uploads/abc.png into an absolute URL when the API is cross-origin. */
export function assetUrl(path) {
  if (!path || /^https?:\/\//.test(path)) return path;
  const base = config.apiBaseUrl.startsWith('http') ? new URL(config.apiBaseUrl).origin : '';
  return `${base}${path}`;
}
