/**
 * "Sign in with Google" using Google Identity Services (GIS). Google renders its own button in an
 * iframe and returns a signed ID token, which the API verifies before creating the session cookie.
 * Shown only when the server publishes a Google client id (Settings: GOOGLE_CLIENT_ID).
 */
import { useEffect, useRef, useState } from 'react';
import { useGetPublicSettingsQuery } from '@/features/settings/settingsApi';

const SRC = 'https://accounts.google.com/gsi/client';
let loading;

function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.google?.accounts?.id ? resolve(window.google) : reject(new Error('Google sign-in failed to load')));
    s.onerror = () => {
      loading = null;
      reject(new Error("Couldn't load Google sign-in."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function GoogleButton({ onCredential, text = 'continue_with', note }) {
  const { data: settings } = useGetPublicSettingsQuery();
  const clientId = settings?.auth?.googleClientId;
  const box = useRef(null);
  const handler = useRef(onCredential);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    handler.current = onCredential;
  });

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    loadGis()
      .then((google) => {
        if (cancelled || !box.current) return;
        google.accounts.id.initialize({
          client_id: clientId,
          callback: (r) => r?.credential && handler.current(r.credential),
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
          context: 'signin',
        });
        google.accounts.id.renderButton(box.current, { type: 'standard', theme: 'filled_black', size: 'large', text, shape: 'rectangular', logo_alignment: 'center', width: Math.min(400, box.current.offsetWidth || 320) });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [clientId, text]);

  if (!clientId) {
    // Outside production, say why the button is missing instead of hiding it silently.
    if (!settings?.setup?.googleSignIn) return null;
    return (
      <div data-testid="google-setup-hint">
        <button type="button" disabled className="flex h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-md border border-line-strong bg-sunken text-sm font-medium text-ink-muted">
          <GoogleG /> Continue with Google
        </button>
        <p className="mt-2 text-center text-xs text-warning">Google sign-in isn't set up yet: add the Google client ID in Admin → Settings → Sign-in (or GOOGLE_CLIENT_ID on the server). This note only appears outside production.</p>
        <Divider />
      </div>
    );
  }
  return (
    <div>
      <div ref={box} className="flex min-h-[44px] justify-center" data-testid="google-button" />
      {note && <p className="mt-2 text-center text-xs text-ink-muted">{note}</p>}
      {failed && <p className="mt-2 text-center text-xs text-ink-muted">Google sign-in couldn't load. Use your email and password instead.</p>}
      <Divider />
    </div>
  );
}

const Divider = () => (
  <div className="my-6 flex items-center gap-4 text-[10px] font-semibold uppercase tracking-[0.28em] text-ink-muted">
    <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
  </div>
);

/** Google's "G" mark (official colours), for the placeholder only; the live button is drawn by Google. */
function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.4 6.9-17.7z" />
      <path fill="#FBBC05" d="M10.6 28.6A14.6 14.6 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.2A24 24 0 0 0 0 24c0 3.9.9 7.5 2.7 10.8l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
