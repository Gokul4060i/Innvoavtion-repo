# Security audit (Phase 3)

**Scope:** the API (`server/`), the storefront/dashboards (`client/`), hosting configuration, and operational scripts.

**Method:**
- Manual code review of every route, middleware and service.
- Dependency audit.
- Automated regression tests for each finding.
- Black-box checks against a production-mode rehearsal: HTTPS, secure cookies, proxy, enforced CSP.

**Date:** 29 Oct 2026.

**Result:**
- Everything found was fixed before deployment, each with a test.
- Remaining risks are listed at the end. They need decisions or external services, not code fixes.
- `npm audit --omit=dev`: **0 vulnerabilities** in both apps.
  - The new image library (sharp) was first installed at a version with known libvips CVEs. It was moved to the patched 0.35.5 before use.

## Findings fixed

| # | Area | Finding | Severity | Fix | Test |
|---|---|---|---|---|---|
| 1 | Sessions | Signing out only deleted the cookie in the browser. A copied session token kept working for up to 7 days. | High | Each sign-in gets a session ID. Sign-out records it as revoked (with a TTL until the token's own expiry), and every request checks it. Other devices stay signed in. "Sign out everywhere" still bumps the token version. | `auth.test.js` "signing out revokes that session…"; smoke test "Sign out revokes the session" |
| 2 | Rate limiting | The SEO router's limiter (120/min, plain-text reply) was mounted at the app root, so it applied to **every** API request. Busy stores would have hit it far below the intended 300/min API limit. | High (availability) | Limiter scoped to `/sitemap.xml`, `/robots.txt` and `/seo` only, with a JSON reply. | `ratelimit.test.js` "limiter scope" |
| 3 | Brute force | The login limiter counted **successful** sign-ins too. There was no per-account limit, so one account could be guessed from many IPs. | Medium | Only failed attempts count. A second limiter per account (any IP, 50/hour by default) was added. | `ratelimit.test.js` |
| 4 | Abuse | The public contact form (creates tickets and staff notifications) was limited only by the global 300/min. | Medium | 10 submissions per hour per IP. | `ratelimit.test.js` |
| 5 | Access control | Managers could assign orders or returns to staff whose role can't handle them (e.g. an inventory clerk), or to customers' IDs. | Medium | The assignee must be an active admin or hold `orders.process`/`orders.manage` (orders), or `returns.manage`/`orders.manage` (returns). | `security.test.js` "work assignment" |
| 6 | Payments | `POST /payments/razorpay/verify` would accept a valid signature **without** checking capture and amount with Razorpay if the key ID was missing but the secret was set (misconfiguration). | Medium | Verify refuses (503) unless the gateway client is configured. Startup rejects a half-configured key pair. | `security.test.js` "payments" |
| 7 | Secrets in logs | With SMTP missing in production, full email bodies (including one-time reset and invite tokens) were written to logs. | Medium | In production only "email not sent" is logged. Bodies appear only in development. | Code review; `check-env` flags missing SMTP in production |
| 8 | PII in logs | Request logs included query strings, which can hold customer names and emails typed into staff searches. | Low | Logs record the path only. | Code review |
| 9 | Log injection | `X-Request-Id` from the client was echoed into logs and response headers unvalidated. | Low | Accepted only if it matches `[\w.-]{1,64}`, otherwise a fresh UUID. | `security.test.js` "request handling" |
| 10 | Token leakage | Password-reset tokens stayed in the address bar and browser history after the page loaded. They could also have reached analytics. | Low | The page keeps the token in memory and strips it from the URL. Analytics never sends query strings except on `/shop`. | Browser journey "Password recovery" (asserts the URL no longer has `token=`) |
| 11 | Uploads | Images were stored byte-for-byte as uploaded: camera GPS metadata was kept, crafted files survived, and nothing stopped decompression bombs. | Medium | Every upload is decoded and re-encoded with sharp to WebP (1600 px + 600 px), metadata stripped. Decodes over 40 MP and undecodable files are refused, as are images under 200×200. | `validation.test.js` "image upload" (EXIF stripped, bomb refused, broken file refused) |
| 12 | Coupons | The per-customer limit was enforced only by counting earlier orders (in practice the cart lock also serialised it). | Low | Atomic per-customer counter incremented inside the checkout transaction, with a unique index. | `security.test.js` "the per-customer counter is enforced…" (fails if the guard is removed) |
| 13 | Clickjacking/XSS hardening (storefront) | The static storefront had no security headers. | Medium | `vercel.json` / `netlify.toml`, generated from one config: CSP (`default-src 'self'`, scripts only from self + Razorpay + optional analytics, `frame-ancestors 'none'`, `object-src 'none'`), HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP. Fonts are now self-hosted, so no third-party style/font origins are needed. | Smoke test "Security headers"; all browser journeys ran with the CSP enforced and showed no violations |
| 14 | Production config | Plain `http://` origins could be configured in production. | Low | Production startup requires `https://` for `CLIENT_URL`. `check-env` also flags test keys in production, demo data, missing SMTP/webhook secret and local uploads. | `check-env` run against bad configs |
| 15 | Data integrity | A product form bug saved an empty GST rate as **0%** and an empty "was" price as ₹0. | Medium (tax correctness) | The empty value is matched before number coercion. The server also drops a compare-at price that isn't above the price. | Browser journey "tax exclusive" (₹104 tax, not ₹14) |
| 16 | Public data | Customer full names in public reviews | — | Already shortened to "Ananya I." on the public endpoint (verified). | — |

## Areas reviewed with no issues found

| Area | What was checked |
|---|---|
| **Broken access control / IDOR** | Every route's guard was reviewed (see the permission table in `server/API.md`). Customers only ever query with `user: req.user.id`, and other IDs return 404. Staff scoping (own tasks, unclaimed or own orders, own activity), the employee directory without contact details, and owner-only permissions on roles all hold. Covered by `rbac.test.js`, `isolation.test.js` and the browser journeys (packer/support/inventory denied admin pages and APIs → 403). |
| **Privilege escalation** | Registration ignores `role`; profile updates ignore role, email and status. Owner-only permissions can't be added to staff roles. A role change or deactivation takes effect on the next request (role is never in the token). |
| **Injection** | All input is validated with Zod and replaced by the parsed value. `$` and dotted keys are stripped (NoSQL operators). Regex searches are escaped. There's no `$where` or server-side JavaScript. Sort fields are whitelisted. |
| **XSS** | React escapes all output. There's no `dangerouslySetInnerHTML`, `innerHTML` or `eval` anywhere. Email HTML escapes every value. JSON-LD and `/seo` pages escape `<` and HTML entities (tested with a `</script>` product name). CSV cells starting with `= + - @` are neutralised. |
| **CSRF** | SameSite=Lax httpOnly cookie, plus an Origin check on every state-changing request (403 for foreign origins; verified live by the smoke test). The Razorpay webhook is exempt but HMAC-verified. |
| **Authentication** | Bcrypt (12 rounds). The same error and a dummy hash compare for unknown email and wrong password. Reset tokens are single-use, 30 minutes, stored hashed. Password change needs the current password and revokes other sessions. JWT is HS256 with issuer/audience and a ≥32-character secret; placeholder secrets are refused in production. |
| **Payments** | Prices, discounts, tax, shipping and totals are computed on the server only. Orders are marked paid only after HMAC verification plus a gateway fetch confirming capture and amount, or a signed webhook. Webhooks are idempotent and retried on failure. Late payments after cancellation are auto-refunded. No card data touches the server. |
| **Exposed secrets** | No secrets in the repository or the client bundle (checked the build for `rzp_`, `mongodb`, `JWT`). `.env*` is git-ignored except `.env.example`. The browser receives only the public Razorpay key ID. |
| **Error handling** | 500 responses are generic; stack traces go to logs only (verified by test and smoke test). |
| **Uploads (other)** | Permission required. File type from magic bytes. Random names. Served with `nosniff` and an immutable cache. SVG is refused. |

## Remaining risks / recommendations (not fixed in code)

| Risk | Why it remains | Recommendation |
|---|---|---|
| No two-factor sign-in for staff | Needs a TOTP/SMS design decision and recovery process | Use long unique passwords for the owner and managers. Consider adding TOTP before the team grows. Review the audit log weekly. |
| `X-Forwarded-For` can be spoofed by anyone who calls the API host directly (bypassing Vercel) | Inherent when trusting proxy headers behind a CDN rewrite | Affects only rate-limit keys and audit IPs, not authorisation. Optionally put the API behind Cloudflare and allow only its IPs, or keep the API URL unpublished. |
| Rate limits and the catalogue cache are in-memory, per instance | Fine for one instance | With several instances, use a shared store (Redis) for rate limits. |
| Registration reveals whether an email already has an account | A common trade-off for usability | Acceptable. Login and password reset don't reveal it. |
| No breached-password check | Needs an outbound call to HaveIBeenPwned (k-anonymity) | Optional future improvement. |
| No bot protection (CAPTCHA) on register/contact | Not needed at launch; rate limits apply | Add Cloudflare Turnstile if spam appears. |
| Razorpay CSP allows `https://*.razorpay.com` | Razorpay doesn't publish an exact list | Watch the browser console during the first live payment. Tighten if desired. |
| Policy texts are templates | Legal, not technical | Have Privacy/Terms/Returns reviewed and fill in the grievance officer (Settings → Business). |

## Phase 4 addendum: Vercel deployment review

| Area | Result |
|---|---|
| Secrets in the browser | The built bundle (`client/dist`) was searched for `rzp_live`, `rzp_test_`, `mongodb`, `JWT_SECRET`, `CRON_SECRET` and `SMTP_PASS`: nothing found. `VITE_*` holds only the API path, branding and analytics IDs. The Razorpay key **id** is served at runtime by `/settings/public`; the secrets never leave the function. |
| Database network access | Vercel's Atlas integration (`0.0.0.0/0` + `readWriteAnyDatabase`) is **not used**. The docs require Static IPs (Option A) or Render egress IPs (Option B), plus a `readWrite`-on-one-database user. |
| Cron endpoint | `/api/v1/internal/jobs/*` requires `Authorization: Bearer <CRON_SECRET>`, compared in constant time. Without it the API refuses to start on Vercel. Unknown jobs return 404. Jobs are idempotent. |
| Rewrite marker (`__bn`) | Used only to rebuild the URL inside the same Express app. A forged marker can only reach routes that are already public through `/api/*`, each enforcing its own authentication. Covered by tests. |
| Vercel Node helpers | If enabled by mistake, they would shadow Express's response methods and consume the webhook body. The wrapper removes them and replays the exact bytes. Webhook signature verification is tested with and without helpers. |
| Client IP / rate limits | Vercel overwrites `X-Forwarded-For`, so `TRUST_PROXY=1` cannot be spoofed. Limits are stored in MongoDB and shared by all instances. If the store fails, requests are allowed (availability over strictness) and the failure is logged. |
| Preview deployments | Indexing is blocked (`robots.txt`). The docs require a separate database, test keys and a sandbox SMTP for Preview, and keep Vercel Deployment Protection on. |
| Post-response work | Emails and notifications are kept alive with `waitUntil`, so none are silently lost. This was a reliability fix, not a security one. |

Remaining Vercel-specific risk: with `RATE_LIMIT_STORE=mongo`, rate limiting depends on database availability, and it fails open.


## Phase 5 addendum: mobile apps

| Area | Result |
|---|---|
| Mobile sessions | Bearer tokens with a separate audience (`brightnest-mobile`), issued **only to customers** (staff get 403). They are stored in the Keychain or Keystore via `expo-secure-store`, never in AsyncStorage. Revocation is the same as for cookies (per-session `sid`, token version on password change or block). Tested both on the server and in the app. |
| CSRF | Bearer requests skip the Origin check, because no ambient credential is involved. When an `Authorization` header is present, cookies are ignored, so a forged header can't ride on a browser session. Cookie requests from foreign origins are still refused (tested). |
| CORS | Unchanged. Native apps send no `Origin`. A browser page on an unknown origin can't send `Authorization` (preflight refused). |
| Secrets in the app | The bundle holds only public `EXPO_PUBLIC_*` values. The e2e suite scans every exported JS chunk for the test Razorpay secrets, the JWT secret, `mongodb://` and `rzp_live_`, and none were found. |
| Payments | Native Razorpay SDK with server-created orders. The app's success result is only a claim: the server verifies the signature or webhook. Amounts come from the server (tested in paise). |
| Post-sign-in redirect | Only in-app paths are accepted (`safeNext`), so a crafted link can't send the user elsewhere. |
| Web build of the app | For development and tests only. The token is kept in `sessionStorage`, which is weaker than an httpOnly cookie, so this build is not deployed. |

Remaining mobile risks:
- In-app account deletion is not built yet; both stores require it.
- No certificate pinning. Standard TLS is used, which is acceptable for this threat model.
- A stolen unlocked phone has the customer session for up to `MOBILE_SESSION_DAYS`. The customer can revoke it by changing their password from any device.


## Phase 6 addendum: Sign in with Google

| Area | Result |
|---|---|
| Token verification | `google-auth-library` checks the signature (Google's rotating keys), issuer, expiry and that the **audience is one of our client ids**. Unverified emails are refused. |
| Account matching | By Google `sub`, never by email alone. An existing account is linked only when Google is authoritative for the address (gmail.com or a Workspace `hd`), following Google's guidance. Other addresses get `GOOGLE_LINK_REQUIRES_PASSWORD`. |
| Account takeover | Staff can never use Google. A second Google account can't claim an email already linked to another one. A password reset by the mailbox owner removes any Google link made with a non-authoritative address, and signs every device out (defence against pre-registered accounts). |
| Secrets | Only public client ids are used, and there is no client secret. The website reads its id from `/settings/public`. |
| CSRF / CSP | The endpoint is a normal JSON POST covered by the Origin check (website) or a bearer request (apps). The CSP allows only `accounts.google.com/gsi/*` for script, style, frame and connect. |
| Rate limiting | Shares the auth limiter with registration and password reset. |
