# Deploying Brightnest

> **Deploying on Vercel (storefront and API together)?** Use [VERCEL.md](VERCEL.md). This guide covers the API on Render or Docker with the storefront on Vercel or Netlify, which is Option B in VERCEL.md §2.

The live setup has three parts:

```
 customers ──HTTPS──▶  Storefront (Vercel or Netlify)      static React build: client/dist
                         ├─ /api/*, /uploads/*  ──proxy──▶  API (Render, Railway, Fly, any Docker host)
                         ├─ /sitemap.xml, /robots.txt ─▶     Node 22 · server/
                         └─ link-preview bots ──────────▶   /seo/* pre-rendered pages
 Razorpay ──webhook──────────────────────────────────────▶  API  ──▶  MongoDB Atlas (replica set)
```

The storefront forwards `/api` to the API, so the browser only ever talks to **one domain**:
- the session cookie is first-party and needs no CORS;
- a strict SameSite cookie setting works;
- Razorpay webhooks go straight to the API's own URL.

The order of work is **database → API → storefront → domain → payments → email → smoke test**. Expect about 2–3 hours the first time. Every external account you need is listed in [EXTERNAL_ACCOUNTS.md](EXTERNAL_ACCOUNTS.md).

> Keep two environments: **staging** (Razorpay test keys, its own database) and **production** (live keys, its own database). Each has its own environment variables; never share a database or a JWT secret between them. Do every step below on staging first, run the smoke test there, then repeat for production.

---

## 1. Database — MongoDB Atlas

1. **Create the cluster.** At cloud.mongodb.com create a project, then a cluster.
   - **Choose Flex or M10, not Free.** Free clusters are capped at 0.5 GB of storage and 100 operations per second, which is too small for a live store, especially with product photos stored in the database.
   - Flex keeps the last 8 daily snapshots.
   - M10+ adds configurable snapshots and point-in-time restore.
   - Region: **Mumbai (ap-south-1)** or the closest region to your API host.
2. **Database Access.** Create a user `brightnest-app` with the built-in role **readWrite on `brightnest`** only, and a strong generated password.
   - Create a second user `brightnest-backup` with **read on `brightnest`** for the backup script.
3. **Network Access.** Allow only your API host's outbound IPs; Render lists them under the service's *Connect → Outbound*.
   - `0.0.0.0/0` works but relies on the password alone. Use it only if your host has no fixed egress IPs, together with a long random password.
4. **Connection string.** Copy it from *Connect → Drivers*. The database name goes in the path:
   ```
   mongodb+srv://brightnest-app:<password>@<cluster>.mongodb.net/brightnest?retryWrites=true&w=majority
   ```
5. **Backups.** Under *Backup*, confirm snapshots are on. Atlas alerts are covered in [OPERATIONS.md](OPERATIONS.md#monitoring-and-alerts).

---

## 2. API — `server/`

You can use Render (blueprint included), or any Node 22 host or Docker host.

### Render

1. Push the repository to GitHub/GitLab.
2. In Render: **New → Blueprint**, pick the repo; it reads `render.yaml`. This creates `brightnest-api`:
   - region Singapore, plan Starter;
   - health check `/health/ready`;
   - images stored in MongoDB (`STORAGE_DRIVER=gridfs`), so no disk is needed.

   Don't use the free instance type for a live store: it sleeps when idle.
3. Fill in the variables marked *sync: false* (see the table below). `JWT_SECRET` is generated for you.
4. Deploy, then open `https://<service>.onrender.com/health/ready`. You should see `{"status":"ready"}`.
5. Run the seed **once**. Use Render *Shell*, or locally with the production variables:
   ```bash
   cd server
   SEED_ADMIN_EMAIL=you@yourdomain.in SEED_ADMIN_PASSWORD='a-long-passphrase-1' npm run seed
   ```
   Never pass `--demo` in production.
6. Check the configuration end to end. This tests the database, Razorpay keys, SMTP login, HTTPS origins, demo-data absence, uploads and alerts:
   ```bash
   NODE_ENV=production node --env-file=.env.production scripts/check-env.js
   ```
   Keep `.env.production` on your own machine only, or run the script in the Render shell, where the variables already exist.

### Docker (Railway, Fly.io, Cloud Run, ECS, a VPS)

```bash
docker build -t brightnest-api ./server
docker run -d --restart=always --env-file server/.env.production -p 4000:4000 brightnest-api
```

- The image runs as a non-root user and has a built-in health check.
- Behind your own nginx or Caddy, terminate HTTPS there and set `TRUST_PROXY` to the number of proxies in front of the app.

### Production environment variables (API)

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas string from step 1 |
| `JWT_SECRET` | 48+ random characters (Render generates one). Changing it signs everybody out. |
| `CLIENT_URL` | Exact storefront origins, comma-separated: `https://brightnest.in,https://www.brightnest.in`. The first one is used in email links. |
| `STORE_URL` | `https://brightnest.in` (canonical URLs, sitemap, link previews) |
| `API_PUBLIC_URL` | `https://api.brightnest.in`, or the Render URL |
| `COOKIE_SECURE` | `true` (required; the API refuses to start without it) |
| `COOKIE_SAMESITE` | `lax` (default) |
| `TRUST_PROXY` | `2` behind Vercel/Netlify → Render; `1` if clients reach the API through one proxy only. Check it as described [below](#trust_proxy). |
| `STORAGE_DRIVER` | `gridfs`, or `local` with a persistent disk mounted at `UPLOAD_DIR` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Step 6 below |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Step 7 below |
| `ALERT_WEBHOOK_URL` | Optional Slack/Discord/Google Chat incoming webhook for alerts |
| `JOBS_ENABLED` | `true` on exactly one instance (releases unpaid reservations, reconciles refunds) |

The full list with explanations is in [`server/.env.example`](../server/.env.example).

<a id="trust_proxy"></a>
**Checking `TRUST_PROXY`:**
1. After launch, sign in to the admin.
2. Open **Audit log**.
3. Your own action should show your real public IP (compare with any "what is my IP" site).
   - If it shows a Vercel or Render address, increase `TRUST_PROXY` by one.
   - If it is wrong, every visitor shares one rate-limit bucket. A busy day could then lock customers out of signing in.

---

## 3. Storefront — `client/`

### Vercel (recommended)

1. Generate the hosting config with your API's public URL. This fills the proxy rules, security headers (CSP, HSTS…), link-preview bot routing, asset caching and the SPA fallback into `client/vercel.json` and `client/netlify.toml`:
   ```bash
   cd client
   npm run hosting -- https://brightnest-api.onrender.com      # or https://api.brightnest.in
   ```
   Commit the result.
2. In Vercel: **Add New → Project**, import the repo, and set **Root Directory = `client`**. The framework (Vite), build command and output directory are read from `vercel.json`.
3. Environment variables:

   | Variable | Value |
   |---|---|
   | `VITE_API_BASE_URL` | `/api/v1` (keep the default; requests are proxied) |
   | `VITE_STORE_NAME`, `VITE_SUPPORT_EMAIL`, `VITE_SUPPORT_PHONE` | Your details |
   | `VITE_GA_MEASUREMENT_ID` or `VITE_PLAUSIBLE_DOMAIN` | Optional analytics; loads only after the visitor consents |

   `VITE_*` values are public: they end up in the JavaScript bundle. Never put secrets in them.
4. Deploy. Open the preview URL, browse a product, and sign in to the admin.

### Netlify (alternative)

1. Run the same `npm run hosting` command. It also writes `netlify/edge-functions/bot-previews.js`.
2. **Add new site → Import**, base directory `client`. Build settings come from `netlify.toml`.
3. Set the same `VITE_*` variables.

---

## 4. Domain and HTTPS

1. **Storefront domain.** In Vercel: *Project → Settings → Domains*, add `brightnest.in` and `www.brightnest.in`.
   - At your registrar (GoDaddy, Namecheap, Cloudflare…), create the A or CNAME records Vercel shows.
   - Vercel issues and renews the HTTPS certificates and redirects HTTP to HTTPS.
   - Choose one canonical host (for example apex) and let the other redirect to it.
2. **API domain (optional but tidy).** In Render: *Settings → Custom Domains*, add `api.brightnest.in` (a CNAME to the Render host). Render issues the certificate. Then:
   - re-run `npm run hosting -- https://api.brightnest.in`, commit and redeploy the storefront;
   - set `API_PUBLIC_URL=https://api.brightnest.in`.
3. **Update the API's URL variables** to the final domains, then redeploy the API:
   ```
   CLIENT_URL=https://brightnest.in,https://www.brightnest.in
   STORE_URL=https://brightnest.in
   ```
4. **HSTS.** Both the storefront (via `vercel.json`) and the API (via Helmet) send it once on HTTPS. If you're unsure every subdomain will always be HTTPS, remove `includeSubDomains` from `client/hosting.config.mjs` before launch.

---

## 5. Search engines

- `https://brightnest.in/robots.txt` and `https://brightnest.in/sitemap.xml` are served by the API through the storefront.
- In **Google Search Console** and **Bing Webmaster Tools**, verify the domain and submit `https://brightnest.in/sitemap.xml`.
- Share a product link in WhatsApp or Slack to check the preview card (image, title, price).

---

## 6. Razorpay

Do this in **test mode on staging** first.

1. Dashboard → *Account & Settings → API Keys* → generate keys. Put them in the API's `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. Dashboard → *Webhooks → Add New Webhook*:
   - **URL:** `https://<your-api-host>/api/v1/webhooks/razorpay`. Use the API's own host, not the storefront.
   - **Secret:** a long random string. Put the same value in `RAZORPAY_WEBHOOK_SECRET`.
   - **Active events:** `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.
3. Redeploy the API. **Admin → Settings → Payments** should show "Razorpay (test mode)", and checkout should show *Pay online*.
4. Run the payment checks in the launch checklist: a successful payment, a failed payment, cancel and refund, and webhook delivery showing "200" in the Razorpay dashboard.
5. **Going live:**
   - Complete Razorpay KYC and activation.
   - Generate live keys.
   - Create a **separate live-mode webhook** with its own secret.
   - Set the three variables on the production API.
   - Make one small real purchase and refund it.

---

## 7. Email (SMTP)

1. Use any transactional email provider: Brevo, Amazon SES, Postmark, Zoho ZeptoMail, or similar.
2. Verify your sending domain with **SPF and DKIM** records at your registrar. Add a DMARC record such as `v=DMARC1; p=quarantine; rua=mailto:you@yourdomain.in`.
3. Set the variables:
   ```
   SMTP_HOST=…  SMTP_PORT=587  SMTP_SECURE=false  SMTP_USER=…  SMTP_PASS=…
   EMAIL_FROM="Brightnest <orders@brightnest.in>"
   ```
4. Run `scripts/check-env.js`; it logs in to the SMTP server. Then request a password reset for your own account and check it arrives and isn't in spam.

---

## 8. Smoke test

Run after every deploy:

```bash
node scripts/smoke-test.mjs --store https://brightnest.in --api https://api.brightnest.in
# with sign-in checks, using a dedicated test customer you created on the live site:
SMOKE_EMAIL=smoke@brightnest.in SMOKE_PASSWORD='…' node scripts/smoke-test.mjs --store https://brightnest.in --api https://api.brightnest.in
```

It checks:
- headers, the HTTPS redirect and the same-origin API proxy;
- health, products, deep links, link previews, robots.txt and the sitemap;
- asset caching, photos, CSRF refusal, protected APIs and generic errors;
- with credentials: cookie flags, a cart round-trip and session revocation on sign-out.

The manual checks (payments, emails, staff flows) are in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md).

---

## Updating the live site

- **Code.** Push to the main branch; Vercel and Render redeploy automatically. Then run the smoke test.
  - Tabs that customers already have open load the new version automatically if they request a file that no longer exists.
- **Rollback.**
  - Vercel: *Deployments → ⋯ → Promote to production* on the previous deployment.
  - Render: *Events → Rollback*.
  - Database changes in this codebase are additive (new fields have defaults; indexes sync on start), so rolling the code back doesn't need a database rollback.
- **Secrets.** Rotate them by updating the variable and redeploying.
  - Rotating `JWT_SECRET` signs everyone out.
  - Rotating Razorpay keys needs the matching dashboard change.
