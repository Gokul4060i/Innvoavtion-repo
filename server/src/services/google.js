/**
 * Google sign-in: verifies the ID token that Google Identity Services (website) or the Google
 * Sign-In SDK (apps) hands to the client. google-auth-library checks the signature against Google's
 * rotating public keys, the issuer, the expiry and that the audience is one of OUR client ids.
 * Tests and the e2e server replace the verifier (this workspace and CI can't reach Google).
 */
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { getSettings } from './pricing.js';

let client;
let override = null;

/** For tests: replace verification with a function (idToken) => payload, or null to restore. */
export function setGoogleVerifier(fn) {
  override = fn;
}

/** Web client id used by the website button: the server environment wins over Admin → Settings. */
export async function googleWebClientId() {
  if (env.GOOGLE_CLIENT_ID) return env.GOOGLE_CLIENT_ID;
  return (await getSettings()).auth?.googleClientId || null;
}

/** Every client id whose tokens we accept (web + iOS + any set in Admin → Settings). */
export async function googleAudiences() {
  const fromSettings = (await getSettings()).auth?.googleClientId;
  return [...new Set([...env.GOOGLE_AUDIENCES, fromSettings].filter(Boolean))];
}

export const googleConfigured = async () => (await googleAudiences()).length > 0;

/** Returns the verified token payload, or throws. */
export async function verifyGoogleIdToken(idToken) {
  if (override) return override(idToken);
  client ||= new OAuth2Client();
  const ticket = await client.verifyIdToken({ idToken, audience: await googleAudiences() });
  return ticket.getPayload();
}

/**
 * Google is authoritative for an address that ends in @gmail.com, or for a verified address on a
 * Google Workspace domain (`hd` set). Other addresses are verified by Google but owned elsewhere.
 */
export const isAuthoritativeEmail = (p) => Boolean(p?.email_verified) && (/@(gmail|googlemail)\.com$/i.test(p.email || '') || Boolean(p.hd));
