# Deploying Brightnest on Vercel

This guide covers taking the repository from GitHub to a running Vercel deployment with MongoDB Atlas. It replaces nothing in [DEPLOYMENT.md](DEPLOYMENT.md): that guide still covers Render and Docker for the API, and the domain, Razorpay and SMTP steps apply here too.

> **Status:** the Vercel build and the deployed function were checked offline (§11). Nobody has deployed this to a real Vercel account yet, because that needs your accounts and credentials. Treat the site as **not deployed and not production-ready** until you have finished §12 on your own Preview and Production deployments.

---

## 1. Compatibility verdict

The Express API **can** run as a Vercel Function. These changes made that possible:

| Concern in a long-running server | How it is handled on Vercel |
|---|---|
| `app.listen()` | `api/index.js` → `server/src/vercel.js` exports a `(req, res)` handler. No listener. |
| New DB connection per request | The connection is cached on `globalThis` and reused by later and concurrent requests. `attachDatabasePool` closes idle connections before the instance is suspended. |
| In-process timers (release unpaid reservations, settle refunds) | Two Vercel Cron jobs call `/api/v1/internal/jobs/*` with `CRON_SECRET`. Expired reservations are also released during normal traffic, at most once a minute per instance. |
| Emails and notifications sent after the response | Registered with `waitUntil()`, so the instance stays alive until they finish. *(Without this, emails could be lost when the instance freezes. Found in Phase 4 and fixed.)* |
| Uploads saved to local disk | Stored in MongoDB GridFS. Vercel's disk is read-only and temporary, so `STORAGE_DRIVER=local` is refused at start-up. |
| In-memory rate limits | A MongoDB store shared by all instances (`ratelimits` collection, TTL-expired). |
| Index builds on start-up | Off on Vercel. Run `npm run db:indexes` once per release instead. |
| Native modules (`sharp`, `bcrypt`) | Prebuilt Linux x64 binaries ship in the 51 MB bundle (limit 250 MB). Image upload and resize were tested from an isolated copy of the built function. |
| Razorpay webhook needs the raw body | `NODEJS_HELPERS=0`. If Vercel's helpers are added anyway, the wrapper restores the exact bytes; this is tested both ways. |
| Request body limit (4.5 MB on Vercel) | `MAX_UPLOAD_MB` defaults to 2. Values above 4 are refused on Vercel. |
| Function timeout | `maxDuration: 60`. The slowest request is a large report or image upload, which takes a few seconds. |

Nothing in the backend needs a persistent process, WebSockets or long jobs. **There is one blocker that is about your plan, not the code: network access to Atlas (§2).**

## 2. Architecture decision (yours to make)

Your constraint was: *"Never disable database authentication or use unrestricted network access as a permanent production solution."*

- Vercel Functions run from changing AWS addresses.
- Atlas can only allowlist fixed IPs.
- Vercel's own Atlas integration adds `0.0.0.0/0` and a `readWriteAnyDatabase` user, so **don't use it.**

The **Hobby** plan is for non-commercial use only, and a shop taking payments is commercial. So Vercel **Pro** is needed in both options.

| | **Option A: everything on Vercel** | **Option B: storefront on Vercel, API on Render** |
|---|---|---|
| Atlas network access | Vercel **Static IPs** add-on (Pro): fixed egress IPs for the project. Allowlist only those. | Allowlist Render's regional outbound ranges (free, shared by Render services in that region), or Render **Dedicated IPs** (Pro workspace, extra fee) for exclusive addresses. |
| Approx. monthly cost* | Vercel Pro $20/member + Static IPs about $100/project | Vercel Pro $20/member + Render Starter $7 (+ dedicated IPs if wanted) |
| Moving parts | One project, one deploy | Two projects. The storefront proxies `/api` to Render, and the cookie stays first-party. |
| Background jobs | Vercel Cron + on-demand release | In-process timers on Render (`JOBS_ENABLED=true`) |
| Config in repo | root `vercel.json` (`npm run vercel:config`) | `client/vercel.json` (`cd client && npm run hosting -- https://<api>`) + `render.yaml` |
| Tested here | Yes: built with the Vercel CLI and run offline (§11) | Yes: Phase 3 HTTPS rehearsal |

\*Check current prices on the Vercel and Render pricing pages before deciding.

**Recommendation.**
- **For a small store, choose Option B.** It meets the network rule for the least money, and the setup was rehearsed end to end in Phase 3.
- **Choose Option A** if one platform matters more than about $100/month, or if you want exclusive egress IPs.

The code supports both, so you can move between them later without code changes.

*Temporary exception for testing only:* Atlas lets you add a **temporary** access-list entry that deletes itself after 6 hours, 1 day or 1 week. Using `0.0.0.0/0` that way on a **separate staging cluster**, with its own user and a long random password, is acceptable while you trial Preview deployments. Never do it on the production cluster.

The rest of this guide is **Option A**. For Option B, follow [DEPLOYMENT.md](DEPLOYMENT.md) §2 (Render) and §3 (Vercel with Root Directory `client`), then use §§7–12 below.

---

## 3. MongoDB Atlas

Use **two Atlas projects**: `brightnest-production` and `brightnest-staging`. Users, network rules and alerts then can't leak between them.

1. **Create the cluster.** In each project create a cluster in **AWS Mumbai (ap-south-1)**, next to the `bom1` function region.
   - Production: **Flex** or **M10**. Free (M0) has no backups and is too small.
2. **Create a least-privilege user.** Go to *Security → Database Access → Add New Database User*.
   - Authentication: **Password**, click *Autogenerate Secure Password*, and store it in your password manager.
   - Privileges: *Specific Privileges* → **`readWrite`** on database **`brightnest`** (staging: `brightnest_staging`). Nothing else: no Atlas admin, no `readWriteAnyDatabase`.
   - *Restrict Access to Specific Clusters* → this cluster only.
   - Optional: a second user with **`read`** on the same database, for `server/scripts/backup.sh`.
3. **Restrict network access.** Go to *Security → Network Access → Add IP Address*.
   - Option A: the Vercel Static IPs shown in *Project → Settings → Connectivity* after you enable the add-on.
   - Option B: the Render outbound ranges (*Service → Connect → Outbound*).
   - Your own IP, only while you run the seed and index scripts. Tick *temporary* so it expires.
4. **Get the connection string.** Go to *Connect → Drivers* and put the database name in the path:
   ```
   mongodb+srv://brightnest-app:<password>@<cluster>.mongodb.net/brightnest?retryWrites=true&w=majority
   ```
   If the password has special characters, URL-encode them.
5. **Add `MONGODB_URI` to Vercel.** Set it as an environment variable (§5) and mark it **Sensitive**: Production gets the production string, Preview gets the staging string. Never put it in a file in the repository, and never in a `VITE_` variable.
6. **Run the one-off set-up from your machine.** Run it from the IP you allowed temporarily in step 3:
   ```bash
   cd server
   # create indexes (repeat after every release that changes a model)
   MONGODB_URI='<string>' npm run db:indexes
   # first admin + catalogue (never --demo on production)
   MONGODB_URI='<string>' NODE_ENV=production JWT_SECRET=<any-32+-chars> \
     SEED_ADMIN_EMAIL=you@yourdomain.in SEED_ADMIN_PASSWORD='<long passphrase>' npm run seed
   ```
7. **Verify connectivity.** After deploying, `https://<deployment>/health/ready` should return `{"status":"ready"}`.
   - If it returns `503 SERVICE_UNAVAILABLE`, check §13.
8. **Backups.** Under *Backup*, confirm snapshots are on. Flex keeps 8 daily snapshots; M10+ adds point-in-time restore.
   - Test one restore on staging: [OPERATIONS.md](OPERATIONS.md) has the steps and `restore.sh`.
   - Add Atlas alerts for connections > 80% and disk > 80%.

## 4. GitHub

The repository in this hand-off has no commits and no remote. To put it in your existing GitHub repository:

```bash
cd brightnest
git status                       # .env files, node_modules, dist and .vercel must NOT be listed
git add -A
git commit -m "Brightnest: storefront + API, Vercel configuration"
git branch -M main
git remote add origin git@github.com:<you>/<repo>.git
git push -u origin main
```

**If your existing repo already has history:**
- clone it;
- copy these files over it;
- check `git diff`;
- commit on a new branch;
- open a pull request, so Vercel builds a Preview first.

**Before pushing, check that no secrets are tracked:**
```bash
git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v example   # must print nothing
git grep -nE 'rzp_live_|mongodb\+srv://[^<]*:[^<@]+@'           # must print nothing
```

## 5. Vercel project settings (Option A)

**Import the repo.** *Add New → Project → Import* your GitHub repository. Leave **Root Directory = `./`** (the repository root).
- The website imports shared code from `packages/shared/`, which Vercel builds from the full repository.
- For Option B (Root Directory = `client`), keep *Include files outside the root directory in the Build Step* switched on, which is the default.
- The `mobile/` folder is ignored by the Vercel build.

**Build settings.** These come from `vercel.json`; the dashboard should show them as overridden:

| Setting | Value |
|---|---|
| Framework Preset | Other |
| Install Command | `npm ci --prefix client && npm ci --prefix server` |
| Build Command | `npm run build --prefix client` (Vite → `client/dist`) |
| Output Directory | `client/dist` |
| Node.js Version | 22.x (*Settings → Build and Deployment*; also `engines` in package.json) |
| Function region | `bom1` Mumbai (`regions` in vercel.json) |
| Function | `api/index.js`, max duration 60 s |

**Environment variables** (*Settings → Environment Variables*). [`server/vercel.env.example`](../server/vercel.env.example) lists every variable with its environment. In short:

| Variable | Production | Preview | Development |
|---|---|---|---|
| `NODEJS_HELPERS` | `0` | `0` | `0` |
| `NODE_ENV` | `production` | `production` | — |
| `MONGODB_URI` 🔒 | production cluster, db `brightnest` | staging cluster, db `brightnest_staging` | local or staging |
| `JWT_SECRET` 🔒 | random 48+ | **different** random 48+ | — |
| `CRON_SECRET` 🔒 | random 24+ | random 24+ | — |
| `CLIENT_URL` (or `CLIENT_ORIGIN`) | `https://yourdomain.in,https://www.yourdomain.in` | leave empty (deployment URLs are allowed automatically) | — |
| `RAZORPAY_KEY_ID` | **`rzp_test_…`** until §9 is signed off | `rzp_test_…` | — |
| `RAZORPAY_KEY_SECRET` 🔒, `RAZORPAY_WEBHOOK_SECRET` 🔒 | test secrets | test secrets | — |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` 🔒, `EMAIL_FROM` | real provider | sandbox inbox (e.g. Mailtrap) | — |
| `ALERT_WEBHOOK_URL` 🔒 | optional | — | — |
| `VITE_API_BASE_URL` | `/api/v1` | `/api/v1` | `/api/v1` |
| `VITE_STORE_NAME`, `VITE_SUPPORT_EMAIL`, `VITE_SUPPORT_PHONE`, analytics IDs | public values | same | same |

🔒 = mark as **Sensitive**.

**What the three Vercel environments mean:**
- **Production** is used by deployments of `main` and by your domain.
- **Preview** is used by every other branch and pull request. It must point at the staging database and test keys, so testing never touches real orders.
- **Development** is used only by `vercel dev` / `vercel env pull` on a laptop.

Changing a variable has no effect until the next deployment, so redeploy afterwards.

**Security of `VITE_` variables:**
- Only `VITE_*` values reach the browser, and every one of them is public.
- The server refuses to start in production with placeholder JWT secrets, insecure cookies or non-HTTPS origins.

**Deploy.** Push to a branch, or click *Deploy*. Open the Preview URL and work through §12.

**Deployment Protection.** Previews are behind *Vercel Authentication* by default, which suits a shop under test.
- Razorpay webhooks and link-preview bots can't reach a protected Preview.
- To test webhooks on staging, add a *Protection Bypass for Automation* secret and append `?x-vercel-protection-bypass=<secret>` to the staging webhook URL in Razorpay's test dashboard. The alternative is to test webhooks on the Production deployment while it still has test keys.

**Domain.** Under *Settings → Domains*, add `yourdomain.in` and `www.yourdomain.in`, then set the DNS records Vercel shows. HTTPS is automatic.
- Put the same origins in `CLIENT_URL` for Production, then redeploy.

**Cron.** Under *Settings → Cron Jobs* you should see two jobs. They run on Production deployments only.
- On Pro you can change `release-reservations` to `*/5 * * * *` in `client/scripts/hosting.mjs` and run `npm run vercel:config`.

## 6. What `vercel.json` does

It is generated by `npm run vercel:config` from `client/hosting.config.mjs` and `client/scripts/hosting.mjs`. Edit those, not the JSON.

- **Rewrites to the function:** `/api/*`, `/uploads/*`, `/health`, `/health/ready`, `/sitemap.xml`, `/robots.txt`, plus link-preview bots on `/`, `/products/:slug` and public pages.
  - Each rewrite adds `__bn=<original path>`. The function uses it to rebuild the exact URL, then removes it and any rewrite parameters Vercel appends, so Express routing doesn't depend on how Vercel presents the URL. A visitor-supplied `__bn` can only point at another route of the same API, which enforces its own authorization.
- **SPA fallback:** every other path except `/assets/*` → `/index.html`. Deep links and refreshes work, and unknown pages show the app's own "Page not found" screen. A missing `/assets/x.js` returns a real 404, so a stale tab reloads instead of running HTML as JavaScript.
- **Security headers:** CSP (self + Razorpay + optional analytics), HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP.
- **Caching:** hashed assets are cached for a year as immutable; `index.html` is `no-cache`.
- **Crons and function settings:** as above.

## 7. CORS, cookies and auth on Vercel

- **One origin.** The storefront and API share a domain, so the browser makes **no cross-origin requests**. CORS allows only the configured origins plus this deployment's own URLs. Requests from any other `Origin` that change data are refused by the CSRF origin check (tested in §11).
- **Session cookie:** `httpOnly`, `Secure`, `SameSite=Lax`, first-party. No token is stored in `localStorage`.
- **Authorization** is enforced on the server for every route. Roles and permissions come from the database on each request.
- **Client IPs:** `TRUST_PROXY=1` on Vercel. Vercel overwrites `X-Forwarded-For` with the real client IP, so rate limits and the audit log see real addresses and visitors can't spoof them.
- **Search engines:** `robots.txt` disallows everything on Preview and indexes only Production.

## 8. Razorpay on Vercel

1. In the Razorpay dashboard, stay in **Test Mode**. Copy the test Key ID and Secret into Vercel (Preview and Production).
2. Create a webhook (still Test Mode):
   - URL: `https://<production-domain-or-vercel-url>/api/v1/webhooks/razorpay`;
   - events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`;
   - a random secret, which goes in `RAZORPAY_WEBHOOK_SECRET`.
3. Check what the browser can see. Only the key **id** (`rzp_test_…`) reaches it, via `GET /api/v1/settings/public`. Prices and totals are computed on the server, and an order becomes *paid* only after the server checks Razorpay's signature or receives a signed webhook.
4. Production logs a warning while test keys are in use. That is expected until §9.

## 9. Going live with payments (business owner only)

Live keys may be entered **only after the owner has personally completed all of these on the Production deployment with test keys** and recorded the results in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md):

- [ ] a successful card/UPI test payment, so the order shows *paid* and the confirmation email arrives;
- [ ] a failed/cancelled payment, so the order stays unpaid and stock is released after the reservation time;
- [ ] a full refund and a partial refund from the admin, so their status settles via webhook or cron;
- [ ] the Razorpay dashboard shows the webhook deliveries returning 200;
- [ ] COD order → pack → dispatch → deliver → GST invoice;
- [ ] KYC/activation complete in Razorpay, and the settlement bank account verified.

Then replace the three Razorpay variables in **Production only** with the live ones, create the live webhook, redeploy, and make one small real payment and refund it.

## 10. After every deployment

```bash
node scripts/smoke-test.mjs --store https://<deployment-url>
# with a dedicated test customer:
SMOKE_EMAIL=… SMOKE_PASSWORD=… node scripts/smoke-test.mjs --store https://<deployment-url>
```
On a protected Preview, run it with a bypass header, or temporarily allow your IP in Deployment Protection.

## 11. What was verified in this workspace (offline)

There was no Vercel account or Atlas cluster here, so the actual deployment could not be done. Instead:

1. **The build itself.** `vercel build` (Vercel CLI 65.7.0, Node 22) ran on a clean copy of the repo: build succeeded, 1 function (`api/index.js`, 51 MB, nodejs22.x), static output, 2 crons, `shouldAddHelpers: false` when `NODEJS_HELPERS=0` is set in the environment.
2. **The function in isolation.** The built function was copied to a directory without the repository's `node_modules`. This proves every dependency was traced, including the native modules.
3. **The deployed routes.** A local edge executed the compiled `.vercel/output/config.json` routes over HTTPS, in two URL modes: *original path* and the worst case *function path* (`/api/index?…`). It ran against a production-mode, Preview-style environment (`VERCEL=1`, `VERCEL_ENV=preview`), a MongoDB replica set and an SMTP catcher.

Results are in [TEST_REPORT.md](TEST_REPORT.md#phase-4--vercel). Summary:
- smoke test: 15/16 passed with the sign-in checks (HTTP→HTTPS redirect not emulated);
- customer journey: 12/12;
- staff/admin journey: 15/15, including image upload through `sharp`, GridFS, dispatch email, refunds and invoices;
- cron endpoints: authorized only with `CRON_SECRET`;
- crawl: 336 page loads, 7 roles × 3 screen sizes, with 0 errors;
- 153 server tests, 15 Playwright tests (Razorpay simulator) and lint all pass.

## 12. Production test checklist (do on Preview, then on Production)

- [ ] `/health/ready` → `ready`, with the version matching the Git commit
- [ ] Home, shop, product page, search, and a deep link refreshed in the browser
- [ ] `/nope` shows the app's "Page not found"; `/api/v1/nope` returns a JSON 404
- [ ] Register, sign in, sign out, then password reset by email (link opens on the same domain)
- [ ] Guest cart merges into the account; coupon applies; COD checkout; confirmation email
- [ ] Razorpay test payment succeeds (order *paid* only after server verification); a failed payment leaves the order unpaid
- [ ] Admin: product edit + photo upload (appears on the store), stock adjust, order dispatch, refund
- [ ] Employee sign-in: a packer can't open admin pages or call admin APIs (403)
- [ ] Response headers on `/`: CSP, HSTS, `X-Frame-Options`; cookie flags `HttpOnly; Secure; SameSite=Lax`
- [ ] No secrets in the browser: view source and search the JS bundle for `rzp_live`, `mongodb`, `SECRET` (should find only the public key id)
- [ ] `robots.txt`: Preview disallows all; Production lists the sitemap
- [ ] WhatsApp/Slack link preview of a product shows its image and price (Production)
- [ ] *Settings → Cron Jobs*: run each job once with "Run" and check its log for `200`
- [ ] Atlas: the connection count stays low after browsing (pool reuse); the access list contains no `0.0.0.0/0`
- [ ] Smoke test passes
- [ ] Audit log shows your real public IP for your own admin action

## 13. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Build fails at install | Lockfile out of date. Run `npm install` in `client/` and `server/`, then commit both `package-lock.json` files. |
| Function log: `Invalid environment configuration` | The message names the variable: often `CRON_SECRET` missing, `JWT_SECRET` too short, or `CLIENT_URL` not https. Fix it, then redeploy. |
| `/health/ready` → 503 `SERVICE_UNAVAILABLE` | Atlas refused the connection. Check that the Static IPs/Render IPs are in *Network Access*, that the user/password is right (URL-encoded) and has `readWrite` on the database in the URI path, and that the cluster isn't paused. |
| Every request logs "Vercel Node helpers are enabled" | Add `NODEJS_HELPERS=0` to all environments and redeploy. |
| Login works but the next request is signed out | `CLIENT_URL` doesn't include the domain in the address bar, or a mix of `www`/non-`www`. Add both origins. |
| `403 Request origin not allowed.` on forms | Same: the page's origin isn't in `CLIENT_URL`, and isn't this deployment's own URL. |
| Razorpay webhook shows 400 `INVALID_SIGNATURE` | The webhook secret in Razorpay doesn't match `RAZORPAY_WEBHOOK_SECRET` for that environment. |
| Razorpay webhook to a Preview shows 401 | Deployment Protection. Use the bypass query parameter (§5), or test on Production with test keys. |
| Unpaid orders keep stock too long | Cron is daily on Hobby and Production-only. Release also happens during normal traffic. On Pro, set a 5-minute schedule. |
| Image upload → "File is larger than … MB" or 413 | The file is larger than `MAX_UPLOAD_MB` (or Vercel's 4.5 MB limit). Resize before uploading. |
| Many `429 Too Many Requests` in testing | Limits are shared across instances and counted per IP. Automated tests from one IP hit them, so wait out the window or test from several IPs. |
| Slow first request after idle | Cold start: the function loads and connects to Atlas, which typically takes 1–2 s. Later requests reuse the connection. |
| Emails not arriving | Check the SMTP variables in that environment, then the function log for `email send failed`. Preview should use a sandbox inbox. |

## 14. Limitations

- **Not deployed.** Account creation, Atlas set-up, DNS, Razorpay activation and pushing to GitHub need your credentials. None of it was done here.
- **Plans.** Vercel Hobby is non-commercial, so Pro is needed for the shop. Option A also needs the Static IPs add-on to satisfy the database network rule.
- **Cron timing.** Cron is best-effort and Production-only. All jobs are idempotent, and missed runs are caught up by the next run or by on-demand release.
- **Per-instance caches.** Short-lived caches live in each instance: the catalogue for 15 s and the admin dashboard for 30 s. A product edit can take that long to show on every instance.
- **Cold starts** add latency to the first request on a new instance.
- **No live payments yet.** Live payments stay off until §9 is signed off by the owner.
