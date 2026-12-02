/** Web build of the app (development/tests): Google Identity Services' rendered button. */
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useDispatch } from 'react-redux';
import { googleAvailable, loadGis, resolveWebClientId } from '../lib/google';
import { useGetPublicSettingsQuery } from '../lib/api';
import { googleSignIn } from '../lib/session';
import { googleErrorMessage, OrDivider, GoogleSetupHint } from './googleShared';

export function GoogleButton({ onStart, onSignedIn, onError }) {
  const dispatch = useDispatch();
  const box = useRef(null);
  const { data: settings } = useGetPublicSettingsQuery();
  const webClientId = resolveWebClientId(settings);
  const handlers = useRef({ onStart, onSignedIn, onError });
  useEffect(() => {
    handlers.current = { onStart, onSignedIn, onError };
  });

  useEffect(() => {
    if (!googleAvailable(webClientId)) return undefined;
    let cancelled = false;
    loadGis()
      .then((google) => {
        if (cancelled || !box.current) return;
        google.accounts.id.initialize({
          client_id: webClientId,
          ux_mode: 'popup',
          auto_select: false,
          callback: async ({ credential }) => {
            handlers.current.onError?.(null);
            handlers.current.onStart?.();
            const res = await dispatch(googleSignIn({ idToken: credential }));
            if (res.error) handlers.current.onError?.(googleErrorMessage(res.payload));
            else handlers.current.onSignedIn?.(res.payload);
          },
        });
        google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 320 });
      })
      .catch(() => !cancelled && handlers.current.onError?.("Google sign-in couldn't load."));
    return () => {
      cancelled = true;
    };
  }, [dispatch, webClientId]);

  if (!googleAvailable(webClientId)) return settings?.setup?.googleSignIn ? <GoogleSetupHint /> : null;
  return (
    <View>
      <View style={{ alignItems: 'center', minHeight: 48 }}>
        <div ref={box} data-testid="google-sign-in" />
      </View>
      <OrDivider />
    </View>
  );
}
