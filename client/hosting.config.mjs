/**
 * Single source for the storefront's hosting rules. `npm run hosting -- https://api.example.com`
 * writes vercel.json and netlify.toml from this file with your API's public URL filled in.
 */
/**
 * Link-preview bots (WhatsApp, Facebook, X, LinkedIn, Slack…) don't run JavaScript, so they're sent to
 * the API's pre-rendered /seo pages. Search engines (Google, Bing) render the app themselves and get
 * the normal site. Names are matched with their real capitalisation.
 */
export const BOT_UA =
  '.*(facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|TelegramBot|Pinterestbot|redditbot|SkypeUriPreview|Embedly|Iframely|vkShare|Applebot).*';

export const PUBLIC_PAGES = ['shop', 'about', 'contact', 'faq', 'shipping', 'returns', 'privacy', 'terms'];

export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://*.razorpay.com https://accounts.google.com/gsi/client https://www.googletagmanager.com https://plausible.io",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.razorpay.com https://accounts.google.com/gsi/ https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://plausible.io",
  // Google Identity Services renders its button and account chooser in an accounts.google.com iframe.
  'frame-src https://*.razorpay.com https://accounts.google.com/gsi/',
  "frame-ancestors 'none'",
  "form-action 'self' https://*.razorpay.com",
  "base-uri 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};
