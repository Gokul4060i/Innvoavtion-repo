# Brightnest mobile apps (Android and iOS)

The customer storefront now runs as a native app built with **Expo / React Native** (`mobile/`). It sits next to the existing website (`client/`). Both use the same API and share their business logic through `packages/shared/`.

> **Status:**
> - The app is built and tested as far as this workspace allows: unit tests, Android and iOS bundles compiled, and browser journeys through the app's web build against the real API (§9).
> - It has **not** run on a physical phone or simulator, and nothing has been submitted to the App Store or Google Play. That needs your Apple, Google and Expo accounts, plus the device checks in §10.
> - Read **§11 before submitting**: two store requirements are still open.

---

## 1. How the repository fits together

```
client/            Website (React + Vite): storefront, customer account, admin, employee workspace
mobile/            Customer app (Expo SDK 58, React Native 0.88, Expo Router): Android + iOS
packages/shared/   Plain JavaScript used by both — no dependencies of its own:
                     API endpoint definitions (RTK Query), response/error handling,
                     validation rules (zod), price/date formatting, cart and order rules,
                     Razorpay options, brand colours
server/            Express API — one backend for the website and the apps
```

**What is shared** (written once in `packages/shared/src`):

| Area | What it covers |
|---|---|
| `endpoints.js` | Every storefront request: catalogue, cart, checkout, orders, returns, wishlist, reviews, account, auth. The website adds its admin endpoints on top. |
| `api.js` | `createBaseQuery` (cookie mode for the website, bearer-token mode for the apps), `errorMessage`, `fieldErrors`, `qs`, `assetUrl` |
| `validation.js` | Sign-in, registration, address, profile, password, review and contact rules: the same messages on web and mobile |
| `cart.js`, `orders.js` | Guest cart rules (max quantity, merge payload, checkout key), and order rules: cancellable, returnable, awaiting payment, tracking steps, labels, return reasons |
| `format.js`, `razorpay.js`, `theme.js` | Rupee and date formatting, Razorpay Checkout options and verify payload, brand colours and product tones |

**What each app keeps:** screens and components. Web uses Tailwind and DOM; the app uses React Native. Each also keeps its own session storage (cookie vs secure store) and its own Razorpay integration (checkout.js vs native SDK).

**How the shared code is wired in:**
- The shared package has no `node_modules`, so nothing needs installing. The website resolves it with a Vite alias, the app with Metro (`mobile/metro.config.js`), and Jest with `moduleNameMapper`.
- zod and RTK are passed in by each app.
- Pass zod's builders individually (see `client/src/validations/index.js`), not the whole `z` namespace: passing the namespace defeats tree-shaking and adds about 300 KB to the website.

**Why the website wasn't rewritten in React Native:**
- It carries SEO pages, link previews, a strict CSP, the admin and employee dashboards, and Phases 1–4 of testing.
- Rewriting it with react-native-web would put all of that at risk for no customer benefit.

The app also has a web build, which is used **only for development and automated tests**. Don't deploy it. The public website stays `client/`.

## 2. What the app does

The app has four tabs: **Home**, **Shop**, **Cart** and **Account**.

- **Browsing:**
  - The home screen shows the announcement, hero, categories, bestsellers, banners and benefits, from the same homepage content the admin edits.
  - The shop has search, category and sort filters, all driven by the URL, so links like `/shop?category=kitchen-care` work, plus infinite scroll.
  - Product pages have an image carousel, option pickers (pack size, colour…), stock, server price, tax note, highlights, specifications, reviews and related products.
- **Guest features:** a cart priced by the server (`/cart/quote`), coupons and a wishlist, all saved on the device and merged into the account at sign-in.
- **Account:** sign in, register, **continue with Google** ([GOOGLE_SIGN_IN.md](GOOGLE_SIGN_IN.md)), password reset by email (the link opens the website), profile, change password, and addresses.
- **Checkout:**
  - choose an address, or add one, which is then selected automatically;
  - choose standard or express delivery;
  - pay online (Razorpay) or cash on delivery, with the COD limit and fee taken from settings;
  - one idempotency key per checkout, so a double tap can't create two orders.
- **After ordering:** confirmation, then the order list with filters, and order detail with tracking steps, the courier tracking link, the timeline and totals. From there the customer can cancel, pay later for an unpaid online order, request a return, or write a review.
- **Staff:** staff accounts are refused, with the message "Staff accounts sign in on the website". Staff powers are too broad for a token kept on a phone.

## 3. Sign-in and security model

| | Website | Apps |
|---|---|---|
| Credential | httpOnly cookie | Bearer token in **iOS Keychain / Android Keystore** (`expo-secure-store`) |
| How the API tells | default | `X-Brightnest-Client: mobile` at sign-in, then `Authorization: Bearer …` |
| Token audience | `brightnest-web` | `brightnest-mobile` (not interchangeable) |
| Who can sign in | everyone | **customers only** |
| Lifetime | `JWT_EXPIRES_IN_DAYS` (7) | `MOBILE_SESSION_DAYS` (30) |
| Revocation | logout, password change, block | the same (server-side `sid` revocation + token version) |
| CSRF | Origin check | not applicable: no cookies; bearer requests skip the Origin check, and cookies are ignored when a bearer header is present |

Other protections:
- **Server checks the session.** The user object always comes from `GET /auth/me`, never from storage. When the server rejects the token (expired, revoked, blocked), the app deletes it from the device.
- **No secrets in the app.** The app holds only `EXPO_PUBLIC_*` values (API address, website address, store name). The Razorpay **key id** comes from the server for each payment. Secrets stay on the server, and the tests scan the built bundle for them.
- **Server decides prices.** Totals, stock and coupons are computed by the server. The app never trusts its own numbers, and an order is marked paid only after the server verifies Razorpay's signature (or a signed webhook).
- **Web build only.** The token is kept in `sessionStorage` there (cleared when the tab closes). That build is not for production use.

## 4. Running it locally

```bash
# 1. API (from the repository root): see the main README for MongoDB
cd server && npm run dev                     # http://localhost:4000

# 2. App
cd mobile
npm install
cp .env.example .env                          # set EXPO_PUBLIC_API_BASE_URL for your device (below)
npx expo start                                # press a (Android emulator), i (iOS simulator) or w (web)
```

| Where the app runs | `EXPO_PUBLIC_API_BASE_URL` |
|---|---|
| iOS simulator / web | `http://localhost:4000/api/v1` |
| Android emulator | `http://10.0.2.2:4000/api/v1` |
| A real phone on your Wi-Fi | `http://<your computer's LAN IP>:4000/api/v1` |

Notes:
- **Native apps send no `Origin` header**, so nothing needs adding to the server's `CLIENT_URL`. The app's web build in development (`http://localhost:8081`) does need adding to `CLIENT_URL`.
- **Expo Go vs a development build.** Expo Go runs everything except **online payment**: the Razorpay SDK is native code, so the app shows a clear message there. For payments, make a development build: `npx expo run:android` or `npx expo run:ios`, which needs Android Studio or Xcode, or use `eas build --profile development` (§6).
- **Release builds need HTTPS.** Android and iOS release builds refuse plain `http://`, so production must point at `https://…/api/v1`.

## 5. Configuration

| Variable (EAS environment or `mobile/.env`) | Example | Notes |
|---|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | `https://brightnest.in/api/v1` | Public. On Vercel Option A this is the store's own domain + `/api/v1`. |
| `EXPO_PUBLIC_WEBSITE_URL` | `https://brightnest.in` | Opened for help, policies, terms and the password-reset page |
| `EXPO_PUBLIC_STORE_NAME` | `Brightnest` | Shown in the app and on the Razorpay sheet |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | `1234-abc.apps.googleusercontent.com` | Google sign-in (public ids). The iOS id also adds the iOS URL scheme at build time. Empty = button hidden. |

The server needs nothing new except, optionally, `MOBILE_SESSION_DAYS` (default 30).

**App identity** is in `mobile/app.json`: name **Brightnest**, bundle id / package **`in.brightnest.shop`**, URL scheme `brightnest`.
- Change the id **before the first store upload**: it can never change afterwards.
- `ios.infoPlist.LSApplicationQueriesSchemes` lists UPI apps (GPay, PhonePe, Paytm, CRED…), so Razorpay can open them on iPhone.

## 6. Building and publishing with EAS

You need three accounts:
- **Expo**, for EAS Build/Submit. The free tier works for occasional builds.
- **Apple Developer Program**, $99/year: App Store Connect, certificates and TestFlight.
- **Google Play Console**, a one-time $25 fee. New personal developer accounts must run a closed test before production.

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init                      # links the project; writes extra.eas.projectId into app.json
# Set EXPO_PUBLIC_API_BASE_URL etc. per environment: expo.dev → Project → Environment variables
#   development → your staging API, preview → staging API, production → production API

npx eas-cli@latest build --profile development --platform android   # dev client with native Razorpay
npx eas-cli@latest build --profile preview --platform android       # installable APK for testers
npx eas-cli@latest build --profile production --platform all        # store builds (AAB + IPA)
npx eas-cli@latest submit --platform ios                             # → TestFlight / App Store review
npx eas-cli@latest submit --platform android                         # → Play Console track
```

Notes:
- `eas.json` has the three profiles. Store build numbers auto-increment remotely.
- EAS manages signing keys. Download a backup of the Android upload key from expo.dev.
- **Before the first production build:**
  - replace the template images in `mobile/assets/` with Brightnest artwork: app icon 1024×1024, Android adaptive icon layers, splash, favicon;
  - write the store listing: screenshots, description, support URL, and the privacy policy URL (`https://<domain>/privacy`).
- **Store privacy forms:** Google Play's *Data safety* and Apple's *App Privacy*. The app collects name, email, phone, addresses and order history for order fulfilment. Payments are handled by Razorpay. There is no tracking or advertising.
- **OTA updates (optional).** JS-only changes can ship with `eas update` once `expo-updates` is added. Native changes, such as a new SDK or Razorpay SDK, need a new store build.

## 7. Payments in the app

- Online payment uses **react-native-razorpay 3.0.0**, Razorpay's official SDK. It supports the New Architecture through TurboModules. On the web build, the same flow uses checkout.js.
- The flow matches the website:
  1. The app places the order.
  2. The server creates the Razorpay order for the server-computed amount.
  3. The native payment sheet opens.
  4. The result is sent to `POST /payments/razorpay/verify`.
  5. The order is *paid* only after the server checks the signature. The webhook confirms late payments.
- A cancelled sheet leaves the order **awaiting payment**. The customer can pay from the order page until the reservation expires, and nothing is charged.
- **Keep Razorpay in test mode.** The same owner sign-off as the website (VERCEL.md §9) applies before live keys. Also run the payment checks **on a real Android phone and a real iPhone** with test cards and UPI (test VPA `success@razorpay` / `failure@razorpay`).

## 8. Day-to-day commands

```bash
npm test                          # repo root: shared + server + mobile unit tests
npm run lint                      # repo root: website + server + mobile
cd mobile && npm run export:native   # compile Android + iOS bundles (no Xcode/Android SDK needed)
cd e2e && npm run test:mobile     # app journeys in a phone-sized browser (real API, Razorpay simulator)
```

## 9. What was verified here

| Check | Result |
|---|---|
| Shared package tests (`node --test`) | 10 / 10 |
| API tests incl. **11 new mobile-auth tests** | 164 / 164. The mobile-auth tests cover: tokens returned with no cookie; native requests without Origin; staff refused; registration merges the guest cart; logout revokes only that token; web↔mobile tokens not interchangeable; cookies ignored and CSRF still refused for cookie requests; password change revokes old tokens and issues a new one; blocked users lose access; forged tokens rejected. |
| App unit tests (jest-expo) | 12 / 12. They cover: secure-store token handling; bearer and client headers; guest-cart merge at sign-in; launch restore (valid, revoked, offline); sign-out revocation; native Razorpay result mapping, with no secret in the options; guest-cart rules; accessibility of buttons, fields and radios. |
| Android + iOS bundles (`expo export`, Hermes bytecode) | Both compile: about 3.8 MB each, around 1,350 modules |
| `expo-doctor` | 18 / 20. The two failures need the Expo servers, which this workspace can't reach. |
| App journeys in a browser (Playwright, Pixel 7 and iPhone 14 sizes, real API, Razorpay simulator) | **16 / 16**: browse → search → filter → product → cart with server prices and an invalid coupon; wishlist across reload; not-found screens; register with guest-cart merge, a per-tab token and no cookies; COD checkout with an address added in checkout, then cancel; online payment confirmed only after server verification (amount in paise set by the server); a dismissed payment, then paying later; staff refused; wrong password; sign-out revokes the token on the server; signed-out redirect and return; bundle secret scan; screenshots of the key screens |
| Website regression after moving code into the shared package | Lint clean; build unchanged in size (main chunk 520 KB); Playwright **15 / 15** |

## 10. Still to check on real devices

The phone-specific parts can't run here:
- the native Razorpay sheet, and UPI app hand-off on Android and iOS;
- Keychain/Keystore persistence across app restarts and updates;
- the Android back button and iOS swipe-back on every screen;
- keyboard covering fields on small phones;
- VoiceOver/TalkBack labels;
- slow and offline networks (pull-to-refresh, retry);
- tablets, which run in portrait phone layout;
- deep links (`brightnest://product/<slug>`).

Run them on a development or preview build against **staging**, using test keys, before submitting.

## 11. Open items before store submission

1. **In-app account deletion.**
   - *What:* Apple requires apps that let people create accounts to also let them delete their account from inside the app (App Store Review Guideline 5.1.1(v)). Google Play also requires a deletion route.
   - *Status:* not built yet.
   - *To decide first:* invoices must be kept for tax purposes, so the server needs an anonymisation endpoint that keeps order records while removing personal data. That retention rule is for you, with legal advice.
2. **Brand artwork and store listings** (§6). The icons and splash are still Expo's template images.
3. **Push notifications** (order shipped / delivered) and an in-app notification list are not built. For now, order emails keep customers informed, and the order screen shows live status and tracking.
4. **Password reset** finishes on the website, through the emailed link. Universal links / App Links could open it inside the app later.
