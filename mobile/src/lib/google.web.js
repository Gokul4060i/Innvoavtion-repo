/**
 * Web build of the app (development/tests): Google Identity Services, as on the website. GIS only
 * returns a token from a click on its own rendered button, so the web build shows that button
 * (see GoogleButton.web.js) instead of calling getGoogleIdToken().
 */
import { config } from './config';

export const resolveWebClientId = (settings) => config.googleWebClientId || settings?.auth?.googleClientId || '';
export const googleAvailable = (webClientId) => Boolean(webClientId);

let loading;
export function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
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

export async function getGoogleIdToken() {
  return { status: 'error', message: 'Use the Google button.' };
}
