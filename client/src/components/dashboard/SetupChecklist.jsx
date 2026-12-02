/**
 * Tells the owner what still has to be configured before customers see Google sign-in and online
 * payments (UPI, cards…). Only rendered for users who can manage settings.
 */
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useGetSettingsQuery } from '@/features/settings/settingsApi';

const MESSAGES = {
  onlinePayments: {
    keys_missing: ['Online payments (UPI, cards, net banking, wallets) are off', 'Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET on the server (test keys first), then redeploy. Until then customers only see cash on delivery.', '/admin/settings?tab=payment'],
    switched_off: ['Online payments are switched off', 'Turn on "Online payments" in Settings → Payments.', '/admin/settings?tab=payment'],
  },
  googleSignIn: {
    not_configured: ['"Sign in with Google" is hidden', 'Paste your Google Web client ID in Settings → Sign-in (setup steps in docs/GOOGLE_SIGN_IN.md).', '/admin/settings?tab=auth'],
  },
};

export function SetupChecklist({ className = '' }) {
  const { data } = useGetSettingsQuery();
  const items = Object.entries(data?.setup || {})
    .filter(([, v]) => v)
    .map(([k, v]) => MESSAGES[k]?.[v])
    .filter(Boolean);
  if (!items.length) return null;
  return (
    <div className={`rounded-xl border border-warning/30 bg-warning-soft p-4 ${className}`} role="status" data-testid="setup-checklist">
      <p className="flex items-center gap-2 text-sm font-semibold text-warning"><AlertTriangle className="h-4 w-4" /> Finish setting up your store</p>
      <ul className="mt-2 space-y-2">
        {items.map(([title, text, to]) => (
          <li key={title} className="text-sm text-ink-soft">
            <span className="font-medium text-ink">{title}.</span> {text}{' '}
            <Link to={to} className="font-medium text-gold-600 hover:underline">Open settings</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
