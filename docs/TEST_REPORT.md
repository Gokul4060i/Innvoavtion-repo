# Test report (Phases 3–7)

Phase 4 (Vercel) and Phase 5 (mobile apps) results are in their own sections at the end: [Phase 4](#phase-4--vercel), [Phase 5](#phase-5--mobile-apps) and [Phase 6](#phase-6--sign-in-with-google).

**Date:** 29 Oct 2026.

All checks below ran on a **production rehearsal**. It mirrors the live setup as closely as possible without your accounts:
- **API:** `NODE_ENV=production`, secure cookies, `TRUST_PROXY=1`, production rate limits, images in GridFS.
- **Database:** MongoDB 8 replica set.
- **Email:** real SMTP delivery to a local mail catcher.
- **Storefront:** the production build behind an **HTTPS** edge that applies the same rules as the generated `vercel.json`: security headers with an enforced CSP, the `/api` proxy, link-preview bot routing, SPA fallback, and the HTTP→HTTPS redirect.

**What could not be tested here:**
- **Real Razorpay.** There were no keys and the network blocks it. Payment logic was tested against a gateway stub that uses Razorpay's real signature scheme, plus outage simulations.
- **Your live domain, Vercel, Render, Atlas and email provider.** These need your accounts.

The [launch checklist](LAUNCH_CHECKLIST.md) covers both on staging and production.

## Summary

| Area | Result |
|---|---|
| Server integration tests | **124 / 124 passed** (13 files) |
| Browser journeys (customer, staff, admin) | **27 / 27 steps passed** on the HTTPS rehearsal, no CSP violations |
| Analytics consent | **2 / 2 passed** |
| Playwright suite (`e2e/`, Razorpay simulated in the browser) | **15 / 15 passed** |
| Layout crawl (7 roles × phone 390 px, tablet 768 px, desktop 1366 px) | **336 page loads**: 0 console errors, 0 failed API calls, 0 horizontal overflow, 0 dead links. 30 permission screens and 6 404 pages, all intended. |
| Production smoke test (`scripts/smoke-test.mjs`) | **16 / 16 passed** |
| Load and concurrency tests | No overselling; performance numbers below |
| Backup → restore drill | Passed (all collections and indexes matched; API served restored data) |
| Lint (both apps), production build | Clean |
| `npm audit --omit=dev` | 0 vulnerabilities (both apps) |

## 1. Server tests (`cd server && npm test`)

| File | Tests | Covers |
|---|---|---|
| auth | 12 | Registration rules, no self-assigned roles, generic login errors, forged tokens, blocked accounts, password reset (no enumeration, single use, expiry), **server-side session revocation on sign-out** |
| rbac | 10 | Every role against admin/staff APIs, owner-only permissions, immediate role changes and deactivation, own-task scoping |
| isolation | 7 | Customers can't read or change other customers' orders, addresses, returns or reviews; mass assignment; staff notes hidden |
| products | 9 | CRUD, uniqueness, drafts and soft delete, stock never below zero, the atomic stock guard alone, **catalogue cache clears on stock/price change** |
| checkout | 16 | Browser prices ignored, price snapshots, shipping/COD, 12 concurrent buyers for 3 units → exactly 3, rollback, duplicate submit, coupon rules and limits, **GST inclusive/exclusive, per-product rates and HSN, tax-inclusive refunds, tax off** |
| payments | 17 | Forged signatures, gateway verification, uncaptured/mismatched amounts, webhook signatures, duplicate and retried webhooks, failed payments, reservation expiry with late payments, auto-refund, **refund reconciliation without webhook, Razorpay unreachable at checkout and at verification** |
| orders | 14 | Fulfilment workflow, transitions, cancellation rules, returns and refunds, reviews, **courier tracking links (and unsafe links refused), confirmation email** |
| validation | 15 | Error formats, NoSQL injection, CSRF, headers, CORS, **image re-encoding (EXIF stripped), broken files, decompression bombs**, health checks |
| security | 8 | Audit regressions: assignment rules, release-own-claim, verify-without-gateway, per-customer coupon counter (fails if the guard is removed), request-ID sanitising |
| seo | 5 | robots.txt, sitemap without drafts, Open Graph + JSON-LD with escaping, noindex 404s |
| reports | 5 | Sales/product/coupon reports, CSV formula-injection escaping, customer-export permission + audit |
| ratelimit | 4 | Failed-login lockout, successful logins not counted, contact-form limit, **SEO limiter scoped to SEO routes** |
| storage | 2 | GridFS storage, caching and ETag, malformed names |

## 2. Browser journeys (Playwright, HTTPS rehearsal, CSP enforced)

**Customer (desktop):**
1. Browse, category filter and price sort (sorted correctly).
2. Search with results, and with none (empty state).
3. Product page: title, description and Product JSON-LD present; guest wishlist.
4. Cart quantities; the server flags quantity above stock (`insufficient_stock`).
5. Unknown and paused coupons rejected with a reason.
6. Registration: weak password rejected, then success. The guest cart and wishlist merged.
7. WELCOME10 applied and a COD checkout placed (₹1,996 − ₹200 + ₹30 COD = ₹1,826; GST included).
8. Confirmation email delivered over SMTP.
9. Order timeline viewed, then the order cancelled; **stock restored** (68 → 72).
10. Sign out.
11. **Password recovery by email:** the token is removed from the URL, the new password works, and reusing the link is refused.
12. Old password refused, new one accepted.

**Staff and admin (phone for the packer, tablet for inventory):**
1. Owner sets a courier tracking link and the place of supply.
2. Owner creates a campaign coupon and copies its share link.
3. Owner uploads a photo (1800×1350 JPEG, 231 KB → **49 KB WebP**). The store uses `srcset` with 600w and 1600w.
4. Customer opens the share link; the coupon applies automatically, the order is placed and **stock decreases**.
5. Packer (390 px) claims, picks, packs and dispatches with tracking.
6. Packer is refused admin and support pages, and the customer-list, settings and stock-adjust APIs (**403**).
7. Customer sees **Track shipment** pointing at the courier URL, 2 unread notifications, and the dispatch email.
8. Manager marks the order delivered; the **GST invoice** shows HSN 6307 and a CGST + SGST split.
9. Customer requests a return and writes a review.
10. Support approves, receives (**restock** 71 → 72) and refunds ₹399 (the item price minus its coupon share). Support is refused the all-orders API.
11. Manager approves the review; it appears on the product page.
12. Inventory clerk (768 px) restocks +5; the store shows it immediately. Clerk is refused admin.
13. Owner downloads orders, inventory and coupons CSVs; the coupon report shows the campaign.
14. Owner switches tax to exclusive (₹578 → ₹682, ₹104 GST added) and back.
15. Audit log shows settings, dispatch, stock adjustment, refund, coupon and upload.

**Playwright suite (`cd e2e && npm test`):**
- Runs the production build against the real API on a throwaway database.
- Razorpay Checkout is replaced in the browser by a simulator that signs results with Razorpay's HMAC scheme, so the real verification code runs.
- 15/15 tests passed, including:
  - a successful payment confirmed **once** even when the callback and webhooks repeat;
  - a failed payment never confirms the order, and retrying from the order page works;
  - a forged "success" with a bad signature is rejected;
  - when the customer closes the tab, the webhook alone confirms the order;
  - unpaid orders release stock when the reservation expires;
  - accounts, recovery, cart, coupons and browsing.
- One test had a timing race (it read the product list before re-sorted results arrived). The test now waits for the new results; the app's sorting was correct.

**Consent:**
- The banner shows; nothing loads before consent or after "No thanks"; the script loads only after "Allow"; the privacy page explains it.
- Global Privacy Control means no banner and no analytics.

## 3. Load and concurrency (production mode, 2 vCPU container running API and MongoDB together)

**Dataset:** 120 products, 5,000 customers, 50,000 orders (`scripts/generate-load-data.js`). Each test used 20 concurrent connections for 10 seconds.

| Endpoint | Before Phase 3 fixes | After |
|---|---|---|
| `GET /products` (shop page) | 66 req/s, p50 287 ms, p99 746 ms | **916 req/s**, p50 19 ms, p99 54 ms |
| `GET /products?q=…` (search) | 95 req/s, p99 365 ms | **952 req/s**, p99 50 ms |
| `GET /products/slug/:slug` | 205 req/s, p99 190 ms | **1,620 req/s**, p99 28 ms |
| `POST /cart/quote` | 294 req/s, p99 120 ms | 304 req/s, p99 128 ms |
| `GET /orders/mine` | 195 req/s, p99 171 ms | 214 req/s, p99 154 ms |
| `GET /auth/me` | 719 req/s, p99 55 ms | 769 req/s, p99 54 ms |
| `GET /reports/dashboard` | **2 req/s, p50 2.1 s** | **673 req/s** (cached 30 s; uncached 94–485 ms) |
| `GET /orders` (admin list) | 25 req/s, p50 386 ms | **272 req/s**, p50 35 ms |
| 12-month sales report (50k orders) | 5.2 s | 2.0 s |
| 12-month orders CSV (50k rows, 6 MB, streamed) | — | 1.9 s |

**Checkout:**
- **Flash sale:** 200 shoppers check out simultaneously for one item with 50 in stock → **exactly 50 orders, 150 "insufficient stock", final stock 0** (11.9 s; was 31 s before reordering the transaction).
- **Mixed products:** 40 shoppers buying continuously across 114 products → 400 orders, 0 failures, **28 orders/s**, p50 0.9 s, p95 1.2 s.
- **Same item, 20 concurrent buyers:** p50 0.5 s, p95 3.9 s. This is the worst case: every checkout updates one stock record, and MongoDB retries the conflicting transactions.

**Fixes made from these results:**
- Index for the admin order sort.
- `estimatedDocumentCount` for unfiltered lists.
- 15 s catalogue cache, cleared on any product or stock write.
- 30 s dashboard cache with indexed status counts.
- Category totals computed without per-line lookups.
- Stock reserved first inside the checkout transaction.
- The storefront no longer downloads the charting library (first load is about 262 KB gzipped).

**Query plans on the 50k dataset:** every key query (my orders, admin lists by status and date, queue, coupon per customer, expired reservations, shop listing, customers) uses an index; none scans the collection.

## 4. Backup and recovery drill

1. `backup.sh` made an archive with checksums.
2. `restore.sh --drop` restored it into a new database: **345 documents, 24 collections, all counts equal; order indexes 10/10**.
3. The API started on the restored database, `/health/ready` reported ready, and the owner signed in.

## 5. Failures found and fixed during testing

Each one has a regression test or a journey step:

1. Sign-out didn't revoke the session on the server.
2. The SEO rate limiter applied to the whole API (found when journeys hit unexpected 429s).
3. The product form saved an empty GST rate as 0% and an empty "was" price as ₹0 (found by the tax journey: ₹14 instead of ₹104).
4. Moving the stock reservation first briefly made the last unit unsellable. The concurrency test caught it before it shipped; fixed by not re-checking reserved stock.
5. Packers couldn't release a claimed order. The API and a **Release it** link were added.
6. Shipping, returns, FAQ and contact pages had hard-coded rates, return window and a sample address. They now come from Settings.
7. A gateway outage produced a generic 500. It now gives a clear message and reserves nothing.
8. The storefront preloaded the dashboard chart library for every visitor.
9. Plus the audit findings in [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

## 6. Unresolved / not verifiable here

| Item | Status | What to do |
|---|---|---|
| Real Razorpay payment, failure, refund and webhook retries | Covered by server tests and browser tests with a signature-accurate simulator (success, failure, forged signature, duplicate callbacks, webhook-only, expiry); not run against Razorpay itself | Run the payment section of the launch checklist on staging (test keys), then one small live payment |
| Razorpay Checkout under the enforced CSP | CSP allows `https://*.razorpay.com`; the Razorpay window couldn't load here | Watch the console during the first staging payment |
| Real hosting (Vercel/Netlify, Render, Atlas, DNS, TLS certificates) | Configs generated; rehearsed locally with the same rules | Follow DEPLOYMENT.md; run the smoke test on staging and production |
| Real email deliverability (spam folders, SPF/DKIM) | SMTP sending verified against a local server | Verify with your provider and a real inbox |
| Courier tracking link formats | Not verified (courier sites unreachable from here) | Enter each courier's link format in Settings and test one |
| Docker image build | Dockerfile written; Docker isn't available in this workspace | `docker build ./server` once, or use the Render blueprint (no Docker needed) |
| Two-factor sign-in for staff | Not implemented | See SECURITY_AUDIT.md remaining risks |
| Legal texts | Templates | Lawyer review before launch |

**Production readiness:** the code and configuration passed every check that can run without your accounts. The application is **not yet production-ready**, because the acceptance criteria that need the live environment haven't been checked: real payments, the live domain, and the live end-to-end test. They are listed in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) section F, for you to sign off.


---

<a id="phase-4--vercel"></a>
## Phase 4 — Vercel

**Date:** 29 Oct 2026. There was no Vercel account, Atlas cluster or GitHub remote in this workspace, so **nothing was deployed**. What was verified:

1. **Build.** `vercel build` (Vercel CLI 65.7.0, Node 22) ran on a clean copy of the repository with `NODEJS_HELPERS=0`. The build succeeded. Output: `client/dist` as static files, one Node function `api/index.js` (nodejs22.x, 51 MB including `sharp` and `bcrypt` Linux binaries, `shouldAddHelpers: false`), 18 compiled routes and 2 cron jobs.
2. **Isolated function.** The function was copied out of `.vercel/output` into a directory with no access to the repository's `node_modules`, then loaded from there. This proves the file tracing is complete.
3. **Edge emulation.** A local HTTPS edge executed `.vercel/output/config.json` route by route (headers → filesystem → rewrites → error). It invoked the isolated function with the headers Vercel adds.
   - Environment: `VERCEL=1`, `VERCEL_ENV=preview`, `NODE_ENV=production`, Mongo rate-limit store, GridFS, SMTP to a mail catcher, MongoDB 8 replica set.
   - It ran in two URL modes: the function sees the **original path** (Vercel's current behaviour), or the **function path** `/api/index?…` (worst case).

| Check | Result |
|---|---|
| Server tests (`npm test`) | **153 / 153**, including 20 new tests for the Vercel handler: URL rebuild, helpers on/off, raw-body webhook signatures, JSON bodies. Also `waitUntil` registration, cron auth, a shared rate limit across instances, and env refusals (`CRON_SECRET`, local storage, upload size). |
| Playwright e2e (simulated Razorpay) | **15 / 15** |
| Lint (client + server) | clean |
| Route probes | `/`, deep links and unknown pages → `index.html`; `/api/v1/nope` → JSON 404; missing `/assets/*.js` → 404; `/health`, `/health/ready` (version = Git SHA); `robots.txt` blocks crawling on Preview; `sitemap.xml`; bot previews on `/products/:slug` and `/returns` |
| Smoke test (`scripts/smoke-test.mjs`) | Final build, with the sign-in checks: **15 / 16**: cookie `HttpOnly; Secure; SameSite`, session round-trip, server-side sign-out revocation. The one failure is "HTTP redirects to HTTPS": the emulator has no plain-HTTP listener on the same host. Vercel redirects to HTTPS itself; check this on the real deployment. |
| Customer journey (function-path mode) | **12 / 12**: browse, search, SEO tags, cart + stock validation, coupons, register + merge, COD checkout, confirmation email, cancel + restock, sign out, password reset by email, sign in |
| Staff/admin journey (function-path mode) | **15 / 15**: settings, campaign coupon, **photo upload (sharp → WebP, GridFS)**, campaign checkout, packing on a phone, permission refusals, tracking email, delivery + GST invoice, return + refund, review moderation, restock, reports/CSV, tax mode switch, audit log |
| Cron endpoints | 401 without the secret; `release-reservations` and `reconcile-refunds` → 200 with it |
| Secret scan of the built bundle | no `rzp_*`, `mongodb`, JWT/cron/SMTP secrets |
| Role × viewport crawl (original-path mode) | **336 page loads** (7 roles × 390/768/1366 px): 0 console errors, 0 failed API calls, 0 overflow, 0 dead links. 30 permission screens and 6 not-found pages, all intended (same as Phase 3). |

**Found and fixed in Phase 4:**
1. **Emails could be lost on Vercel.** Order, reset and notification emails were sent after the response without `waitUntil`, so a suspended instance could drop them. They are now kept alive (`server/src/utils/background.js`), and tested.
2. **`build.env` in `vercel.json` is ignored** by the current CLI. Helpers stayed on until `NODEJS_HELPERS=0` was set as an environment variable. The docs now say so, and the function removes the helpers itself if they are present (JSON bodies and webhook signatures tested both ways).
3. **Rewrite parameters were appended to the query string** (`?path=…`, `?slug=…`, `?page=…`), and the URL Express sees depended on Vercel's behaviour. Each rewrite now carries the original path, and the function normalises the URL.
4. **`/health` and `/health/ready` were not routed to the function** on Vercel. Rewrites were added.
5. The version in `/health` ignored Vercel's commit SHA. Fixed.
6. The upload size could exceed Vercel's 4.5 MB body limit. Values above 4 MB are now refused on Vercel.
7. `API_PUBLIC_URL` defaulted to `http://localhost:4000` on Vercel, which put a wrong webhook URL in `check-env`. It now defaults to the deployment's own origin.
8. The smoke test treated Preview's "block all crawlers" `robots.txt` as a failure. It now recognises Preview.

**Test-harness notes (not product defects):**
- **Rate limits during the crawl.** All automated traffic comes from 127.0.0.1, so the shared per-IP limits (300 API requests/min, 20 sign-ins/hour) were reached. Limits were switched off **for the crawl only**; journeys and the smoke test ran with limits on.
- **Fresh staging data.** The staff journey needs fresh staging data. Staging was reseeded (`seed --reset --demo`, development mode) before it ran.
- **Consent test.** The analytics consent test needs a separate analytics-enabled build and wasn't rerun. The front end is unchanged since Phase 3, where it passed.

**Not verifiable here** (see [VERCEL.md §12](VERCEL.md#12-production-test-checklist-do-on-preview-then-on-production) for the checklist to run on the real deployment):
- the real Vercel build environment and runtime, including cold-start time, Fluid concurrency and cron delivery;
- Atlas over the internet, Static IPs, TLS certificates and DNS;
- Razorpay (test mode) against the real API, including Checkout under the CSP and webhook delivery through Deployment Protection;
- real email delivery.

**Status:** the code and configuration pass every check that can run without your accounts. **The site is not deployed and not production-ready.** Deployment and the checks in VERCEL.md §12 still have to be done on your accounts, and live payments stay off until the owner signs off §9.


---

<a id="phase-5--mobile-apps"></a>
## Phase 5 — Mobile apps (Android and iOS)

**Date:** 29 Oct 2026. The project is now a shared monorepo:
- the website (`client/`) is unchanged for users;
- a new Expo app (`mobile/`) serves customers;
- shared code lives in `packages/shared/`;
- the API (`server/`) gained bearer-token sign-in for the apps.

There were no phones, simulators or store accounts in this workspace. See [MOBILE.md §10](MOBILE.md#10-still-to-check-on-real-devices) for the device checks that remain.

| Check | Result |
|---|---|
| Shared package (`node --test`) | **10 / 10**: base query (bearer and client headers, 401 handling), unwrapping, error helpers, endpoint definitions match the website's requests, formatting, validation rules, guest-cart rules, order rules, Razorpay options (no secret fields) |
| API (`vitest`) | **164 / 164**, including 11 new mobile-auth tests |
| App unit tests (`jest-expo`) | **12 / 12**: secure-store session lifecycle (sign-in, restore, revoked, offline, sign-out), native Razorpay result mapping, guest cart, accessible buttons, fields and radios |
| App lint (`eslint-config-expo`, React Compiler rules) | clean |
| Android + iOS release bundles (`expo export`, Hermes) | both compile, about 3.8 MB each |
| `expo-doctor` | 18 / 20. Two checks need Expo's servers (unreachable here). |
| App journeys, web build on Pixel 7 / iPhone 14 viewports (`npm run test:mobile`) | **16 / 16** against the real API and the Razorpay simulator |
| Website regression | Lint clean; production build main chunk 520 KB (unchanged); website Playwright **15 / 15**; `vercel build` succeeds (the function stays 51 MB and excludes `mobile/`) |

**Found and fixed during Phase 5:**
1. **Bundle size.** Passing zod's whole namespace into the shared schema factory stopped tree-shaking, adding about 300 KB to the website's main bundle. The builders are now passed individually, and a comment warns about it.
2. **Disabled buttons.** In the app they still reported presses through their parent component. They now use React Native's `disabled` and `aria-disabled` (caught by a unit test).
3. **Radio state on web.** Radio choices didn't expose their checked state to assistive technology on the web build. They now set `aria-checked` as well as `accessibilityState`.
4. **New address at checkout.** An address added during checkout wasn't selected afterwards. It is now selected automatically.
5. **Flaky test.** An API test checked for an order email immediately, while emails are sent in the background. It now waits (it had failed 1 run in 4 under load).
6. **Leaked subscription.** The launch session check kept an RTK Query cache subscription open. It is now a one-off request.

**Not verifiable here:**
- the native Razorpay SDK and UPI hand-off;
- secure storage on real devices;
- store review.

Account deletion, which both stores require, is **not built yet** ([MOBILE.md §11](MOBILE.md#11-open-items-before-store-submission)).

**Status:** the app works end to end against the real API in automated tests. It is **not released**: it needs device testing, brand artwork, account deletion and store accounts first. Live payments stay off until the owner signs off, as for the website.


---

<a id="phase-6--sign-in-with-google"></a>
## Phase 6 — Sign in with Google

**Date:** 30 Oct 2026. Customers can now sign in with Google on the website and in the apps. Google itself is simulated in all tests, because there are no Google client ids yet and Google is unreachable here. Everything after token verification is the real code. Details are in [GOOGLE_SIGN_IN.md](GOOGLE_SIGN_IN.md).

| Check | Result |
|---|---|
| API (`vitest`) | **175 / 175**, including 11 Google tests (account matching, linking rules, staff refusal, takeover defences, bearer tokens for the apps) |
| Shared + app unit tests | 10 / 10 and **15 / 15**, including 3 Google SDK tests |
| Lint (website, server, app) | clean |
| Website browser tests | **19 / 19**, including 4 Google tests. Three existing selectors were made exact, because "Sign in" now also matches the Google button. |
| App browser tests | **18 / 18**, including 2 Google tests |
| Android + iOS bundles | compile. With an iOS client id set, the config adds the Google URL scheme (checked with `expo config --type introspect`). |
| `vercel build` | succeeds; the function grows from 51 MB to 53 MB with `google-auth-library` traced in |
| Website bundle | main chunk 523 KB (+3 KB) |

**Found and fixed while building it:**
1. **Expo Go crash.** Importing the Google SDK eagerly would crash the sign-in screen in Expo Go, which lacks the native module. It is now loaded lazily, and the button is hidden there.
2. **Build-time plugin error.** The Google config plugin needs the iOS client id at build time, so a static `app.json` entry broke builds with no id. It is now added by `app.config.js` only when the id is set.

**Not verifiable here:** real Google sign-in on your domain, and on Android and iOS builds with your client ids and signing keys (checklist in GOOGLE_SIGN_IN.md §6).


---

<a id="phase-7--payment-options-and-setup-visibility"></a>
## Phase 7 — Payment options and setup visibility

**Date:** 30 Oct 2026.

**Reported problems:**
- no Google button on the sign-in page;
- only cash on delivery at checkout.

**Cause:** configuration, not code. The local server `.env` has no `GOOGLE_CLIENT_ID` and no Razorpay keys, and both features were designed to hide themselves silently in that case. This was reproduced with the real `.env`: `/settings/public` returned `googleClientId: null` and `onlineEnabled: false`.

**Changes:**
- **Checkout options.** Checkout now lists **UPI, credit/debit card, net banking, wallets** and cash on delivery as separate choices, on the website and in the app.
  - The chosen method opens first in Razorpay Checkout (`prefill.method`). The server still only knows `razorpay` or `cod`, so nothing about payment security changed.
  - The owner can untick methods in Settings → Payments.
- **Setup notes outside production.** Outside production, a missing setup is explained instead of hidden:
  - a greyed-out Google button with a note;
  - disabled online-payment options with a note naming the missing Razorpay variables, or saying online payments are switched off.
- **Owner checklist.** The admin Overview and Settings pages show a "Finish setting up your store" checklist.
- **Google client id in the admin.** It can now be set in Admin → Settings → Sign-in. It's a public value, so no redeploy is needed. The Android app reads it from store settings, while iOS still needs it at build time.

**Results:**
- API **177 / 177**
- shared **11 / 11**
- app unit tests **15 / 15**
- lint clean
- website e2e **21 / 21**, including new tests: method choice opens the matching Razorpay tab; with online payments switched off, the note shows and online options are disabled
- app e2e **19 / 19**, including net banking chosen → Razorpay opens on net banking
- Android and iOS bundles compile
- Screenshots taken against the real local `.env` confirm the notes and checklist appear

**Still needed from you:** real UPI/card payments need Razorpay keys (test keys first), and real Google sign-in needs your Google client ID.
