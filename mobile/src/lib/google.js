/**
 * "Sign in with Google" on phones, using the Google Sign-In SDK (@react-native-google-signin/google-signin).
 * The SDK shows Google's own account picker and returns an ID token for our *web* client id, which
 * the API verifies. Native code: needs a development or store build (not Expo Go).
 */
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { config } from './config';

let configured = false;
let sdk;

/** The SDK is native code that Expo Go doesn't contain: load it lazily so Expo Go still runs (button hidden). */
export function loadGoogleSdk() {
  if (sdk !== undefined) return sdk;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return (sdk = null);
  try {
    sdk = require('@react-native-google-signin/google-signin');
  } catch {
    sdk = null;
  }
  return sdk;
}

/**
 * The Web client id comes from the build (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) or, failing that, from the
 * store's public settings (Admin → Settings → Sign-in). iOS also needs its own client id at build time,
 * because the Google URL scheme is compiled into the app.
 */
export const resolveWebClientId = (settings) => config.googleWebClientId || settings?.auth?.googleClientId || '';
export const googleAvailable = (webClientId) => Boolean(webClientId) && (Platform.OS !== 'ios' || Boolean(config.googleIosClientId)) && Boolean(loadGoogleSdk());

/** Resolves { status: 'success', idToken } | { status: 'cancelled' } | { status: 'error', message }. */
export async function getGoogleIdToken(webClientId = config.googleWebClientId) {
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = loadGoogleSdk() || {};
  if (!GoogleSignin) return { status: 'error', message: 'Google sign-in needs the full app build.' };
  try {
    if (!configured) {
      GoogleSignin.configure({ webClientId, ...(config.googleIosClientId && { iosClientId: config.googleIosClientId }), offlineAccess: false });
      configured = true;
    }
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Always show the account picker, so a shared phone doesn't silently reuse the last account.
    await GoogleSignin.signOut().catch(() => {});
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return { status: 'cancelled' };
    if (!res.data.idToken) return { status: 'error', message: 'Google did not return a sign-in token. Please try again.' };
    return { status: 'success', idToken: res.data.idToken };
  } catch (e) {
    if (isErrorWithCode?.(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) return { status: 'cancelled' };
      if (e.code === statusCodes.IN_PROGRESS) return { status: 'cancelled' };
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return { status: 'error', message: 'Google Play services are needed for Google sign-in on this device.' };
    }
    return { status: 'error', message: 'Google sign-in is not available right now. Use your email and password.' };
  }
}
