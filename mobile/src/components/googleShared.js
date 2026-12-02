import { View } from 'react-native';
import { Text, C } from './ui';

/** Readable message for a failed Google sign-in (the server explains account-linking refusals). */
export function googleErrorMessage(e) {
  if (e?.status === 'FETCH_ERROR') return "Can't reach the server. Check your connection.";
  return e?.data?.error?.message || 'Google sign-in failed. Please try again.';
}

export function OrDivider() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 18, gap: 10 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
      <Text variant="muted">or</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
    </View>
  );
}

/** Outside production only: explains why Google sign-in is missing instead of hiding it silently. */
export function GoogleSetupHint() {
  return (
    <View testID="google-setup-hint">
      <View accessibilityRole="button" accessibilityState={{ disabled: true }} aria-disabled style={{ minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: C.lineStrong, alignItems: 'center', justifyContent: 'center', opacity: 0.6 }}>
        <Text variant="strong" style={{ color: C.inkMuted }}>G  Continue with Google</Text>
      </View>
      <Text variant="muted" style={{ color: C.warning, textAlign: 'center', marginTop: 6 }}>Google sign-in isn’t set up yet: add the Google client ID in Admin → Settings → Sign-in, or EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID for the app. Shown only outside production.</Text>
      <OrDivider />
    </View>
  );
}
