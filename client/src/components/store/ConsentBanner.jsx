import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui';
import { analyticsConfigured, getConsent, setConsent, initAnalytics, trackPageView, onConsentChange } from '@/services/analytics';

export const OPEN_CONSENT_EVENT = 'bn:open-consent';
export const openConsent = () => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));

/** Records page views (when allowed) and shows the consent banner until the visitor chooses. */
export function ConsentBanner() {
  const location = useLocation();
  const [open, setOpen] = useState(() => analyticsConfigured && getConsent() === null);

  useEffect(() => {
    initAnalytics();
    const reopen = () => analyticsConfigured && setOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    const off = onConsentChange(() => trackPageView(window.location.pathname, window.location.search));
    return () => {
      window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
      off();
    };
  }, []);

  useEffect(() => {
    trackPageView(location.pathname, location.search);
  }, [location.pathname, location.search]);

  const hidden = /^\/(admin|staff)(\/|$)/.test(location.pathname) || /\/invoice$/.test(location.pathname);
  if (!open || hidden) return null;
  const choose = (v) => {
    setConsent(v);
    setOpen(false);
  };
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="consent-title" className="no-print fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-pop)] sm:p-5">
      <p id="consent-title" className="text-sm font-semibold text-ink">Help us improve the store?</p>
      <p className="mt-1 text-sm text-ink-soft">
        With your permission we use privacy-friendly analytics to see which pages and products are popular. No names, emails or addresses are shared, and nothing is used for advertising.{' '}
        <Link to="/privacy#analytics" className="text-gold-600 underline">Learn more</Link>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => choose('granted')}>Allow analytics</Button>
        <Button size="sm" variant="outline" onClick={() => choose('denied')}>No thanks</Button>
      </div>
    </div>
  );
}
