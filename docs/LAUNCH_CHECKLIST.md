# Production launch checklist

Work top to bottom. Do it all on **staging** first (Razorpay test mode), then again on **production**. Tick each item only after you have seen it work. Put a name and date against the sign-off at the end.

## A. Accounts and configuration

- [ ] Every account in [EXTERNAL_ACCOUNTS.md](EXTERNAL_ACCOUNTS.md) exists, and staging and production are separate (database, keys, secrets).
- [ ] Atlas: Flex or M10 cluster, app user with readWrite on `brightnest` only, network access restricted (**no `0.0.0.0/0` on production**), snapshots visible under *Backup*.
- [ ] **On Vercel:** the architecture choice in [VERCEL.md §2](VERCEL.md#2-architecture-decision-yours-to-make) is made. Vercel **Pro**; Static IPs (Option A) or the Render API (Option B) allowlisted in Atlas. Variables set per environment as in [server/vercel.env.example](../server/vercel.env.example), including `NODEJS_HELPERS=0` and `CRON_SECRET`. Preview points at the staging database. `npm run db:indexes` has run. Both cron jobs ran once from *Settings → Cron Jobs* and returned 200.
- [ ] API variables set as in [DEPLOYMENT.md](DEPLOYMENT.md#production-environment-variables-api). `NODE_ENV=production`, `COOKIE_SECURE=true`, exact https `CLIENT_URL`, `STORE_URL`, `STORAGE_DRIVER=gridfs` (or a persistent disk).
- [ ] `node scripts/check-env.js` run with the production variables: **"No blocking problems found"**, with the Razorpay keys and SMTP checks passing. Razorpay stays on **test** keys until the owner signs off the payment checks ([VERCEL.md §9](VERCEL.md#9-going-live-with-payments-business-owner-only)).
- [ ] `npm run seed` run once **without** `--demo`. The owner has signed in and changed the password.
- [ ] Hosting config committed: the root `vercel.json` (`npm run vercel:config`, Option A) or `client/vercel.json` (`npm run hosting -- https://<api-host>`, Option B). `VITE_*` values are set and contain no secrets.
- [ ] Custom domain on HTTPS. `http://` redirects to `https://`. The www/apex redirect goes the way you want.
- [ ] `TRUST_PROXY` checked: the audit log shows your real IP after you sign in.

## B. Store setup (Admin)

- [ ] Settings → Business: legal name, GSTIN, address, **state**, support email/phone, **grievance officer**.
- [ ] Settings → Tax: rate(s) confirmed with your accountant. HSN codes on products.
- [ ] Settings → Shipping: rates, processing days, zones, **couriers with tracking links** (test one link by hand).
- [ ] Settings → Payments: methods, COD fee and limit.
- [ ] Settings → Returns: return window.
- [ ] Products: real photos, descriptions, prices, stock. Samples deleted or archived.
- [ ] Coupons: sample codes removed. Launch codes created and tested via a share link.
- [ ] Content: announcement bar, hero and banners updated.
- [ ] Privacy, Terms, Shipping and Returns pages replaced with your reviewed text.
- [ ] Staff invited, each with the right role. Each has signed in once and sees only their modules.

## C. Automated smoke test

```bash
SMOKE_EMAIL=… SMOKE_PASSWORD=… node scripts/smoke-test.mjs --store https://<store> --api https://<api>
```

- [ ] All checks pass. This covers storefront security headers, the HTTPS redirect, the API proxy, `/health/ready`, products, deep links, link-preview tags, robots and sitemap, asset caching, photos, CSRF refusal, protected APIs, generic errors, cookie flags, cart round-trip, and server-side sign-out.

## D. Manual end-to-end checks on the live site

Use a phone for at least the customer and packer parts.

**Customer**
- [ ] Browse, filter by category, sort, search (with and without results).
- [ ] Register a new account. The welcome flow works; the guest cart and wishlist carry over.
- [ ] Forgot password → email arrives (not in spam) → link works once → old password no longer works.
- [ ] Add to cart, change quantities. Asking for more than the stock is refused with a message.
- [ ] Invalid coupon shows a reason. A valid coupon and a share link (`/?coupon=CODE`) both apply.
- [ ] **Online payment (test mode on staging; one small real payment on production):** pay with Razorpay. The order shows **paid** and confirmation and payment emails arrive. The Razorpay dashboard shows the webhook delivered with 200.
- [ ] **Failed payment:** use a failing test card or UPI ID. The order stays **awaiting payment** (no false success) and *Pay now* works again. After the reservation time, an unpaid order is cancelled and stock released.
- [ ] **Duplicate callback:** in Razorpay → Webhooks, **Resend** a delivered `payment.captured` event. Nothing changes (no double emails or stock).
- [ ] Cash on delivery order (if enabled).
- [ ] Order page shows the timeline, and **Invoice** prints with GST correct (CGST+SGST in your state, IGST elsewhere).
- [ ] Cancel an eligible order. Stock is restored; for online payments the refund is created in Razorpay and the order later shows **refunded**.
- [ ] After delivery: request a return; write a review.
- [ ] Share a product link in WhatsApp: the preview shows photo, name and price.

**Staff**
- [ ] Packer (phone): claim → pick → pack → dispatch with tracking. The customer gets the dispatch email and **Track shipment** opens the courier page.
- [ ] Packer can't open Admin pages or other people's claimed orders.
- [ ] Manager: mark delivered; approve the review (it appears on the product page).
- [ ] Support: approve → receive (restock) → refund the return. Stock and payment status update.
- [ ] Inventory: restock with a reason. The store shows the new stock and the stock ledger has the entry.
- [ ] Owner: reports for today show the test orders. Orders, products, coupons and inventory CSVs download. The audit log shows everything above.

**Browser checks**
- [ ] Developer console (F12) on home, product, cart, checkout (including the Razorpay window), account and admin: **no red errors**, and especially no "Refused to … Content Security Policy" messages.
- [ ] Layout checked on a phone, a tablet and a desktop.

## E. Operations

- [ ] Uptime monitors on the storefront and `https://<api>/health/ready`, alerting your phone.
- [ ] `ALERT_WEBHOOK_URL` set. Test it by temporarily using a wrong webhook secret on staging, sending a webhook, and seeing the alert. Then restore the secret.
- [ ] Atlas alerts configured (connections, storage).
- [ ] First `backup.sh` run, copied outside Atlas, and **restore tested** into a scratch database ([OPERATIONS.md](OPERATIONS.md#restoring)).
- [ ] Sitemap submitted to Google Search Console and Bing.
- [ ] Analytics (if used): the consent banner appears; nothing loads before **Allow**; page views arrive after.
- [ ] Rollback steps known (Vercel *Promote*, Render *Rollback*).

## Sign in with Google (if enabled)

- [ ] OAuth consent screen is **published**. The production Web client lists your real domains as JavaScript origins; the Android client has the Play signing SHA-1; the iOS client has the bundle id ([GOOGLE_SIGN_IN.md §2](GOOGLE_SIGN_IN.md#2-google-cloud-set-up-once)).
- [ ] A Google sign-in works on the live website and on Android and iOS builds, and a Google sign-in with a staff email is refused.

## Mobile apps (if launching them)

- [ ] `EXPO_PUBLIC_API_BASE_URL` points at the production **https** API in the EAS *production* environment, and at staging in *development* and *preview*.
- [ ] Brand icon, adaptive icon and splash have replaced the template images. Bundle id / package `in.brightnest.shop` (or yours) is final.
- [ ] Device checks in [MOBILE.md §10](MOBILE.md#10-still-to-check-on-real-devices) are done on a real Android phone and a real iPhone, including a Razorpay **test** payment, a UPI hand-off and a cancelled payment.
- [ ] Account deletion is available in the app ([MOBILE.md §11](MOBILE.md#11-open-items-before-store-submission)), as required by both stores.
- [ ] Store listings are complete: screenshots, privacy policy URL, Google *Data safety*, Apple *App Privacy*. The apps have gone through TestFlight and a Play closed test.

## F. Acceptance criteria (sign-off)

| Criterion | How it's verified | Staging | Production |
|---|---|---|---|
| All role permissions work on the server | `rbac.test.js`, `security.test.js`; D: Staff checks (403 on forbidden APIs) | ☐ | ☐ |
| All essential buttons and forms work | Browser journeys (TEST_REPORT); section D | ☐ | ☐ |
| Customers cannot access other customers' data | `isolation.test.js`; try another order ID in the URL (404) | ☐ | ☐ |
| Stock and payment status stay consistent | Concurrency tests and flash-sale load test; D: cancel/return/restock checks | ☐ | ☐ |
| Failed payments don't create false successful orders | `payments.test.js` (forged signature, uncaptured, amount mismatch); D: failed payment | ☐ | ☐ |
| Admin and employee workflows tested | D: Staff | ☐ | ☐ |
| No critical errors in browser console or server logs | D: Browser checks; Render logs show no `error` lines during the checks | ☐ | ☐ |
| Backup and recovery documented and tested | E: backup + restore drill | ☐ | ☐ |
| Live website tested end to end | C + D on the production domain | ☐ | ☐ |

**Launch approved by:** ____________________ **Date:** ____________
