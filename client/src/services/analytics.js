/**
 * Privacy-first analytics.
 *
 * - Nothing is loaded unless a provider is configured (VITE_PLAUSIBLE_DOMAIN and/or VITE_GA_MEASUREMENT_ID)
 *   AND the visitor has said yes in the consent banner. Browsers sending Global Privacy Control or
 *   Do Not Track are treated as "no" without asking.
 * - No personal data is sent: no names, emails, phone numbers, addresses or user ids. Query strings are
 *   dropped except on the shop page (search/filter terms), so reset tokens and similar never leave.
 * - Pages in the admin dashboard, employee workspace, account and checkout flows are not tracked
 *   as page views (checkout sends only begin_checkout / purchase events).
 */
import { load, save } from '@/utils/storage';

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID || '';
const PLAUSIBLE_DOMAIN = import.meta.env.VITE_PLAUSIBLE_DOMAIN || '';
const PLAUSIBLE_SRC = import.meta.env.VITE_PLAUSIBLE_SRC || 'https://plausible.io/js/script.manual.js';
const KEY = 'bn_consent_v1';
const UNTRACKED = /^\/(admin|staff|account|checkout|order-confirmation|login|register|forgot-password|reset-password)(\/|$)/;

export const analyticsConfigured = Boolean(GA_ID || PLAUSIBLE_DOMAIN);

const listeners = new Set();
export const onConsentChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function browserOptedOut() {
  try {
    return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
  } catch {
    return false;
  }
}

/** 'granted' | 'denied' | null (not asked yet). */
export function getConsent() {
  if (!analyticsConfigured) return 'denied';
  if (browserOptedOut()) return 'denied';
  return load(KEY, null)?.analytics ?? null;
}

export function setConsent(value) {
  save(KEY, { analytics: value, at: new Date().toISOString() });
  if (value === 'granted') start();
  else stop();
  listeners.forEach((fn) => fn(value));
}

let started = false;
function addScript(src, attrs = {}) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
  document.head.appendChild(s);
}

function start() {
  if (started || !analyticsConfigured || getConsent() !== 'granted') return;
  started = true;
  if (GA_ID) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
    addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`);
  }
  if (PLAUSIBLE_DOMAIN) {
    window.plausible = window.plausible || function plausible() {
      (window.plausible.q = window.plausible.q || []).push(arguments);
    };
    addScript(PLAUSIBLE_SRC, { 'data-domain': PLAUSIBLE_DOMAIN });
  }
}

function stop() {
  if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'denied' });
  // Remove first-party analytics cookies set by GA.
  document.cookie.split(';').map((c) => c.trim().split('=')[0]).filter((n) => n === '_ga' || n.startsWith('_ga_') || n === '_gid').forEach((n) => {
    const host = window.location.hostname;
    for (const domain of ['', `; domain=${host}`, `; domain=.${host.replace(/^www\./, '')}`]) document.cookie = `${n}=; Max-Age=0; path=/${domain}`;
  });
  started = false;
}

/** Call once at startup: resumes analytics if the visitor already agreed. */
export function initAnalytics() {
  if (getConsent() === 'granted') start();
}

const safeUrl = (pathname, search) => `${window.location.origin}${pathname}${pathname === '/shop' ? search : ''}`;

export function trackPageView(pathname, search) {
  if (!started || UNTRACKED.test(pathname)) return;
  const url = safeUrl(pathname, search);
  if (window.gtag && GA_ID) window.gtag('event', 'page_view', { page_location: url, page_title: document.title });
  if (window.plausible && PLAUSIBLE_DOMAIN) window.plausible('pageview', { u: url });
}

const gaItem = (i) => ({ item_id: i.sku || i.variantId, item_name: i.name, item_variant: i.variantLabel, price: i.price, quantity: i.quantity || 1 });

/** E-commerce events. Payloads contain product and order data only — never customer details. */
export function track(event, data = {}) {
  if (!started) return;
  if (window.gtag && GA_ID) {
    const map = {
      view_item: () => ({ currency: 'INR', value: data.price, items: [gaItem(data)] }),
      add_to_cart: () => ({ currency: 'INR', value: data.price * (data.quantity || 1), items: [gaItem(data)] }),
      begin_checkout: () => ({ currency: 'INR', value: data.value, items: (data.items || []).map(gaItem) }),
      purchase: () => ({ currency: 'INR', transaction_id: data.number, value: data.total, tax: data.tax || 0, shipping: data.shipping || 0, coupon: data.couponCode || undefined, items: (data.items || []).map(gaItem) }),
    };
    window.gtag('event', event, map[event] ? map[event]() : {});
  }
  if (window.plausible && PLAUSIBLE_DOMAIN) {
    const props = event === 'purchase' ? { revenue: { currency: 'INR', amount: data.total } } : {};
    window.plausible(event, props);
  }
}
