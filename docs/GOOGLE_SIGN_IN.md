# Sign in with Google

Customers can sign in or create an account with Google on the **website** and in the **Android and iOS apps**. Staff always sign in with email and password.

> **Status:** built and tested with a Google simulator (§6). It has **not** been tried against real Google: that needs the OAuth client ids from your Google Cloud project (§2). The Google button stays hidden until those ids are set.

## 1. How it works

**Website:**
1. The browser shows Google's own button, from Google Identity Services.
2. Google returns a signed **ID token** to the page.
3. The page posts it to `POST /api/v1/auth/google`.
4. The API verifies it and sets the usual httpOnly session cookie.

**Apps:**
1. The Google Sign-In SDK shows Google's account picker and returns an ID token.
2. The app sends it to the same endpoint with `X-Brightnest-Client: mobile`.
3. The app receives its bearer token, which is stored in the Keychain or Keystore.

What the API checks and decides:

| Step | Rule |
|---|---|
| Token | Verified with Google's public keys (`google-auth-library`): signature, issuer, expiry, and **audience must be one of our client ids**. Tokens made for other apps are refused. |
| Email | Must be verified by Google. |
| Returning user | Found by Google's permanent account id (`sub`), not by email, so a changed Gmail address still finds the same account. |
| Existing account with the same email | Linked **only if Google owns that address** (`@gmail.com`, or a Google Workspace domain). Otherwise the customer is asked to sign in with their password. This stops someone from taking over an account by adding its address to a Google account. |
| Staff | Refused: `Staff accounts sign in with email and password.` |
| New user | A customer account is created with no password. They can set one later with "Forgot password". |
| Defence against pre-registered accounts | If someone uses Google to create an account with an address Google doesn't own, the real mailbox owner can take it back with "Forgot password". The reset removes that Google link and signs every device out. |
| Session | Same as a password sign-in: cookie for the website, bearer token for the apps. The guest cart and wishlist are merged. |

## 2. Google Cloud set-up (once)

Use [Google Cloud console](https://console.cloud.google.com/) → *APIs & Services*. Ideally use one project for production and a separate one for staging.

1. **Configure the OAuth consent screen** (Google Auth Platform → *Branding / Audience*):
   - user type **External**;
   - app name Brightnest, support email, logo;
   - links to `https://<domain>/privacy` and `/terms`;
   - your domain under *Authorized domains*.
   - Scopes: only `openid`, `email` and `profile`, which are non-sensitive, so no Google review is needed.
   - Click **Publish app**: while it's in *Testing*, only listed test users can sign in.
2. **Create a Web client** (*Clients → Create client → Web application*):
   - *Authorized JavaScript origins*: `https://<your domain>`, `https://www.<your domain>`, and for development `http://localhost:5173` and `http://localhost:4173`.
   - Redirect URIs aren't needed: popup mode is used.
   - Copy the **client id**. It is the main id for both the website and the apps.
3. **Create an Android client** (*Android*):
   - package name `in.brightnest.shop`;
   - the SHA-1 fingerprints of every signing key: from `npx eas-cli credentials` (Android → keystore), the development build's key, and after the first Play upload, Play Console → *App integrity → App signing key certificate*.
   - The Android client id isn't used in code. Google uses it to recognise the app, and the token's audience is the Web client id.
4. **Create an iOS client** (*iOS*): bundle id `in.brightnest.shop`. Copy the **iOS client id**.

Client ids are **public identifiers**, not secrets. They appear in the website and app code. There is no client secret in this flow, and none should be created or stored.

## 3. Configuration

**Quickest way:** paste the **Web client id** in **Admin → Settings → Sign-in**.
- The website button appears straight away, with no redeploy.
- The Android app picks the id up from the store settings.
- The server accepts tokens for that id.
- If `GOOGLE_CLIENT_ID` is also set on the server, the server value wins.

**Outside production, a missing id is visible:**
- the sign-in pages show a greyed-out "Continue with Google" with a note saying what to add;
- the admin overview shows a "Finish setting up your store" checklist.

Real customers on production never see these notes: there, the button is simply absent until it's configured.

The table below lists the environment-variable route, which is required for iOS builds:

| Where | Variable | Value |
|---|---|---|
| API (Render / Vercel / `.env`) | `GOOGLE_CLIENT_ID` | Web client id. Setting it turns the feature on. |
| API | `GOOGLE_EXTRA_CLIENT_IDS` | iOS client id (comma-separated list of other accepted audiences) |
| Website | — | Nothing to set: the button reads the Web client id from `GET /settings/public` |
| App (EAS environment or `mobile/.env`) | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Web client id |
| App | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | iOS client id. It also adds the iOS URL scheme at build time (`mobile/app.config.js`). |

Notes:
- Use **separate client ids for staging and production**. Preview deployments on `*.vercel.app` URLs must be added as JavaScript origins on the staging Web client, or the button won't work there.
- **The apps need a new build.** Google sign-in uses native code, so after adding the ids, make a new development or store build (`eas build`). In Expo Go the Google button is hidden, because Expo Go doesn't contain the native SDK.

## 4. Security headers (website)

The CSP in `client/hosting.config.mjs` allows Google Identity Services and nothing more. `vercel.json` has been regenerated to match:
- `script-src https://accounts.google.com/gsi/client`
- `style-src https://accounts.google.com/gsi/style`
- `frame-src https://accounts.google.com/gsi/`
- `connect-src https://accounts.google.com/gsi/`

`Cross-Origin-Opener-Policy: same-origin-allow-popups` was already set, which the Google popup needs.

## 5. What customers see

- **Sign-in and register pages (website and app):** a Google button above the email form, with "By continuing with Google you agree to the terms and privacy policy" on the register page.
- **Profile:** `GET /users/me` returns `signInMethods`, for example `['google']` or `['password', 'google']`.
- **Changing password:** a Google-only customer sets a password through "Forgot password", because there is no current password to enter.
- **Checking out:** signing in from the cart keeps the cart and returns to checkout.

## 6. Tests

| Suite | What it proves |
|---|---|
| API (`server/tests/google-auth.test.js`, 11 tests) | new account with cookie and cart merge; returning user found by Google id after an email change; linking for Gmail and Workspace addresses; **no linking** for other addresses; staff refused; invalid tokens and unverified emails refused; blocked users refused; a second Google account can't claim an already-linked email; password reset removes a link Google wasn't authoritative for; the app gets a bearer token; the public settings expose only the client id |
| Website browser tests (`e2e/tests/google.spec.js`, 4 tests) | sign up from the cart, then back to checkout with the cart kept and an httpOnly cookie; signing in again reaches the same account; an existing non-Gmail account isn't taken over; staff refused |
| App unit tests (`mobile/__tests__/google.test.js`, 3 tests) | SDK configured with the Web client id; account picker forced each time; cancel and Play-services errors handled; ID token exchanged for a bearer token kept in secure storage |
| App browser tests (`e2e/tests-mobile/google.spec.js`, 2 tests) | new shopper gets an app session (`signInMethods: ['google']`); staff refused |

Google itself is simulated in these tests: `e2e/support/google-simulator.js` stands in for Google Identity Services, and the e2e server signs test tokens. Everything after token verification is the real code.

**Still to try with your real client ids:**
- the website on your real domain (button renders, popup, sign-in);
- an Android development build (SHA-1 correct, account picker, sign-in);
- an iOS development build (URL scheme, sign-in).
