/**
 * Google's official sign-in button (from the Google Sign-In SDK) plus the server sign-in.
 * Hidden when no Google client id is configured.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useDispatch } from 'react-redux';
import { googleAvailable, getGoogleIdToken, loadGoogleSdk, resolveWebClientId } from '../lib/google';
import { useGetPublicSettingsQuery } from '../lib/api';
import { googleSignIn } from '../lib/session';
import { googleErrorMessage, OrDivider, GoogleSetupHint } from './googleShared';
import { Loading } from './ui';

export function GoogleButton({ onStart, onSignedIn, onError }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  const { data: settings } = useGetPublicSettingsQuery();
  const webClientId = resolveWebClientId(settings);
  if (!googleAvailable(webClientId)) return settings?.setup?.googleSignIn ? <GoogleSetupHint /> : null;
  const { GoogleSigninButton } = loadGoogleSdk();

  async function press() {
    if (busy) return;
    setBusy(true);
    onError?.(null);
    const r = await getGoogleIdToken(webClientId);
    if (r.status !== 'success') {
      setBusy(false);
      if (r.status === 'error') onError?.(r.message);
      return;
    }
    onStart?.();
    const res = await dispatch(googleSignIn({ idToken: r.idToken }));
    setBusy(false);
    if (res.error) onError?.(googleErrorMessage(res.payload));
    else onSignedIn?.(res.payload);
  }

  return (
    <View>
      <View style={{ alignItems: 'center', minHeight: 52, justifyContent: 'center' }}>
        {busy ? <Loading label="Signing in with Google" /> : <GoogleSigninButton size={GoogleSigninButton.Size.Wide} color={GoogleSigninButton.Color.Light} onPress={press} accessibilityLabel="Continue with Google" testID="google-sign-in" style={{ width: '100%', height: 52 }} />}
      </View>
      <OrDivider />
    </View>
  );
}
