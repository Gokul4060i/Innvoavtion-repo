# Brightnest API

Express 5 + MongoDB (Mongoose 9) REST API for the Brightnest store. All routes are under `/api/v1`. The full endpoint reference is in **[API.md](API.md)**.

## Setup

```bash
npm install
cp .env.example .env     # then fill in the REQUIRED values (see below)
npm run seed             # roles, settings, catalogue and the first admin account
npm run dev              # http://localhost:4000, restarts on file changes
```

Scripts:

| Command | What it does |
|---|---|
| `npm run dev` | Start with `--watch`, loading `.env` |
| `npm start` | Start for production (env comes from the host; `.env` is not read) |
| `npm run seed` | Idempotent base data; see [Seeding](#seeding) |
| `npm test` | Integration tests (Vitest + Supertest + in-memory MongoDB replica set) |
| `npm run check:env` | Validate the environment and test the database, Razorpay and SMTP connections (run with production values before deploying) |
| `npm run backup` | Logical backup with mongodump (see [docs/OPERATIONS.md](../docs/OPERATIONS.md)) |
| `npx eslint .` | Lint |

Requires Node.js 20.19 or later.

### Environment

Every variable is documented in [`.env.example`](.env.example). Values are validated at start-up by `src/config/env.js`, and the process exits with a clear message if something is wrong.

The minimum for local development:

| Variable | Notes |
|---|---|
| `MONGODB_URI` | Atlas or local replica set (below) |
| `JWT_SECRET` | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `CLIENT_URL` | Origins of the web app, comma-separated. Default dev ports: `http://localhost:5173,http://localhost:4173` |

In production the API also refuses to start unless:

- `COOKIE_SECURE=true`
- `JWT_SECRET` is not a placeholder
- `RAZORPAY_WEBHOOK_SECRET` is set whenever Razorpay keys are set

Never commit `.env`; it is git-ignored.

### Database

Checkout, payment capture, cancellations, returns and stock adjustments run in **MongoDB transactions**, which need a replica set. On a standalone server the API still runs (it logs a warning and skips transactions), but that is not safe for real orders.

**MongoDB Atlas (recommended).**

1. Create a free M0 cluster.
2. Add a database user.
3. Allow your IP under Network Access.
4. Copy the connection string:

```
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/brightnest?retryWrites=true&w=majority
```

**Local single-node replica set.** Either install MongoDB 7 or 8 directly:

```bash
mkdir -p ~/data/brightnest
mongod --replSet rs0 --dbpath ~/data/brightnest --bind_ip 127.0.0.1
mongosh --eval 'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] })'   # once
```

or run it in Docker:

```bash
docker run -d --name brightnest-mongo -p 27017:27017 mongo:8 --replSet rs0 --bind_ip_all
docker exec brightnest-mongo mongosh --eval 'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] })'
```

Then set:

```
MONGODB_URI=mongodb://127.0.0.1:27017/brightnest?replicaSet=rs0
```

Indexes (unique SKUs, emails, order numbers, idempotency keys, text search, and so on) are synced automatically on start-up.

### Seeding

```bash
npm run seed                 # safe to re-run: creates only what's missing
npm run seed -- --demo       # + demo staff, customers, orders, reviews, tasks, a support ticket
npm run seed -- --reset      # drop everything first (refused when NODE_ENV=production)
```

| Variable | Used for |
|---|---|
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` | First owner account (password: 10+ characters with letters and numbers). Nothing is hard-coded; the script stops if these aren't set. |
| `SEED_DEMO_PASSWORD` | Shared password for demo accounts with `--demo` |

The seed creates:

- Default staff roles (Store Manager, Fulfilment, Inventory, Support), editable in Admin → Roles.
- Default business, shipping, payment and returns settings.
- The product catalogue from `scripts/data/catalog.json`, with opening stock.
- Homepage content and sample coupons (`WELCOME10`, `FREESHIP`, `BULK15`, and an expired `DIWALI250`). Delete or edit them before launch.

## Project structure

```
src/
  server.js            boot: env check, DB connect, HTTP server, background jobs, graceful shutdown
  app.js               middleware order: helmet → logging → webhook (raw body) → json → sanitize → /api limiter →
                       origin check → session → routes → 404 → error handler
  routes.js            mounts every module under /api/v1
  config/              env (zod), logger (pino), db (connect + withTransaction), permissions catalogue
  middleware/          auth (session, requireCustomer/Staff/Admin/Permission), validate (zod), security, errors
  models/              User, staff (StaffRole, EmployeeProfile, Task, SupportTicket), catalog (Category, Product,
                       Inventory, StockMovement), commerce (Address, Cart, Wishlist, Coupon, Order, Payment,
                       WebhookEvent, ReturnRequest, Review, Counter), system (Notification, HomepageContent,
                       BusinessSettings, AuditLog)
  modules/<area>/      route handlers per area: auth, catalog, inventory, uploads, cart, orders, payments,
                       returns, marketing, staff, admin
  services/            business logic shared across routes: pricing, orders, payments, razorpay, catalog
                       (atomic stock), email, notify, audit, tokens
scripts/seed.js        seed script
tests/                 integration tests
```

## Payments (Razorpay)

Online payments use **Razorpay Standard Checkout** in test mode until you switch keys. Without keys, checkout offers Cash on Delivery only.

1. Create a Razorpay account. Stay in **Test Mode** and go to Account & Settings → API Keys → Generate Test Key.
2. Put the key id and secret in `.env`:
   ```
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
   ```
3. **Webhook.** Go to Dashboard → Webhooks → Add New Webhook:
   - URL: `https://<your-api-host>/api/v1/webhooks/razorpay`
   - Secret: any strong random string; copy it into `RAZORPAY_WEBHOOK_SECRET`.
   - Active events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.
   - For local testing, expose port 4000 with a tunnel (e.g. `ngrok http 4000` or `cloudflared tunnel --url http://localhost:4000`) and use that URL.
4. Restart the API. Admin → Settings → Payments shows "Razorpay (test mode)", and checkout shows **Pay online**.
5. Pay with Razorpay's [test cards/UPI](https://razorpay.com/docs/payments/payments/test-card-details/), e.g. UPI `success@razorpay`.

How a payment flows:

1. `POST /orders` with `paymentMethod: "razorpay"` re-prices the cart on the server, reserves stock in a transaction, and creates a Razorpay order for the server-computed amount. The response gives the browser the key id and Razorpay order id.
2. The browser opens Razorpay Checkout. Razorpay collects card or UPI details; nothing sensitive reaches this API.
3. On success the browser calls `POST /payments/razorpay/verify`. The API:
   - checks the HMAC signature with the secret;
   - fetches the payment from Razorpay to confirm capture and amount;
   - only then marks the order **paid** and moves it to processing.
4. The webhook confirms the same payment independently, so a closed tab or lost connection doesn't lose a paid order.
   - Events are stored with a unique id, so duplicates are ignored.
   - If processing fails, the event record is removed and the API answers 500, so Razorpay retries.
5. Unpaid orders release their stock after `PAYMENT_RESERVATION_MINUTES`. Before cancelling, the background job asks Razorpay whether a payment was captured. A payment that still arrives for a cancelled order is refunded automatically.
6. Refunds (cancelled paid orders, approved returns) go through the Razorpay Refunds API and are settled by the `refund.processed` webhook. Admins can retry failed ones. COD refunds are recorded as manual.

**Going live:**

- Complete KYC and generate **live** keys.
- Create a separate live-mode webhook with its own secret.
- Update the three variables.
- Run one small real payment and refund.

## Email

Emails are sent with nodemailer over SMTP:

- password reset (30-minute one-time link)
- staff invitation (72-hour set-password link)
- order placed, paid, shipped, delivered and cancelled
- return updates
- support ticket replies

```
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false        # true for port 465
SMTP_USER=...
SMTP_PASS=...
EMAIL_FROM=Brightnest <orders@your-domain.in>
```

Links in emails point to the **first** origin in `CLIENT_URL`. Without `SMTP_HOST`, emails are not sent. In development they are logged at info level (recipient, subject and plain-text body, including the link) so you can follow reset or invite links. In production only a warning is logged; the body is never logged because it can contain one-time tokens. Set up SPF/DKIM for the sending domain with your provider.

## Uploads

`POST /api/v1/uploads/images` accepts JPEG, PNG or WebP up to `MAX_UPLOAD_MB` (default 2 MB):
- The type is checked from the file's bytes, not its name or MIME header.
- Every image is decoded and re-encoded with sharp:
  - two WebP sizes (`<id>-lg.webp` 1600 px, `<id>-sm.webp` 600 px);
  - EXIF/GPS metadata removed;
  - images over 40 megapixels refused.
- The storefront serves both sizes via `srcset`.

Storage (`STORAGE_DRIVER`):
- `local`: files in `UPLOAD_DIR`. Needs a persistent disk in production.
- `gridfs`: files inside MongoDB. No disk needed, and they're included in Atlas backups. This is what the Render blueprint uses.

Both are served at `/uploads/<name>` with an immutable one-year cache.

## Tests

```bash
npm test
```

Tests start a throwaway single-node **MongoDB replica set** with `mongodb-memory-server`. It downloads a `mongod` binary on first run. If your platform has no prebuilt binary, or downloads are blocked, point it at an installed one:

```bash
MONGOMS_SYSTEM_BINARY=/usr/bin/mongod npm test
```

Razorpay is replaced by a local stub in tests (`tests/helpers.js → makeGatewayStub`), and signatures are generated with the test secrets in `vitest.config.js`. No network access or real keys are needed.

| File | Covers |
|---|---|
| `auth.test.js` | Registration (no self-assigned roles, duplicate and weak passwords), generic login errors, permissions loaded from the DB, forged tokens, logout, blocked accounts losing live sessions, password reset (no account enumeration, single use, expiry) |
| `rbac.test.js` | 401 for anonymous users, customers locked out of admin and staff APIs, per-role scoping (fulfilment, inventory, manager), admin-only permissions refused on staff roles, role changes and deactivation taking effect immediately, own-task scoping, directory privacy |
| `products.test.js` | Product CRUD with variants and audit, slug/SKU uniqueness, shopper search/filter/sort/paging, drafts and soft delete, the product form can't overwrite stock, stock never below zero, the atomic stock guard on its own |
| `isolation.test.js` | Customers can't read or change another customer's orders, addresses, returns or reviews (IDOR); mass assignment on profile; staff notes hidden from customers |
| `checkout.test.js` | Browser prices and totals ignored, price snapshots, shipping and COD limits, 12 concurrent shoppers for 3 units → exactly 3 orders, transaction rollback, duplicate submit → one order, coupon rules, per-customer and global limits under concurrency |
| `payments.test.js` | Forged browser "success" rejected, signature + gateway verification, replays, uncaptured and amount-mismatch payments, webhook signatures, duplicate and retried webhooks, failed payments, refunds, reservation expiry with late payments and auto-refund, failed refund retry |
| `orders.test.js` | Pack → dispatch (tracking required) → deliver, invalid transitions, unpaid orders blocked, customer and staff cancellation rules, no double restock, returns window and quantities, restock and refund, support scoping, verified-buyer reviews |
| `validation.test.js` | Field-level errors, malformed JSON, bad ids, 404/413, stable business error codes, no leaked stack traces, NoSQL operator stripping, CSRF origin check, security headers, CORS, image upload type/size/permission checks |
| `ratelimit.test.js` | Failed-login lockout, successful logins not counted, contact-form limit, SEO limiter scoped to SEO routes |
| `security.test.js` | Phase 3 audit regressions: assignment rules, payment verify without gateway, per-customer coupon counter, request-id sanitising |
| `seo.test.js` | robots.txt, sitemap (no drafts), share pages with Open Graph + JSON-LD and escaping, noindex 404s |
| `reports.test.js` | Sales, product and coupon reports; CSV exports and formula-injection escaping; customer export permission + audit |
| `storage.test.js` | GridFS image storage, caching headers/ETag, malformed names |

## Deployment

Checklist for production:

- `NODE_ENV=production`, `COOKIE_SECURE=true`, and a new random `JWT_SECRET` (never reuse the development one).
- `CLIENT_URL` set to exactly your storefront origin(s), e.g. `https://brightnest.in,https://www.brightnest.in`.
- `TRUST_PROXY` set to the number of proxies in front of the API (usually `1` on Render, Railway, Heroku or behind nginx). This keeps rate limiting and audit IPs correct.
- `UPLOAD_DIR` on a persistent disk.
- Razorpay live keys and the webhook secret, plus SMTP credentials.
- `npm run seed` once (no `--demo`), then sign in and change the business details in Admin → Settings.
- Run only one instance with `JOBS_ENABLED=true` if you scale horizontally.

**Hosting the web app.**

- *Same site (recommended).* Serve `client/dist` and proxy `/api/*` and `/uploads/*` to this API on the same domain. Keep `COOKIE_SAMESITE=lax`. This works with nginx, Caddy, Vercel/Netlify rewrites or a Render static site with rewrite rules. The client's `VITE_API_BASE_URL` stays `/api/v1`.
- *Subdomains of one site* (`www.example.com` and `api.example.com`). Set `VITE_API_BASE_URL=https://api.example.com/api/v1` in the client build. Keep `COOKIE_SAMESITE=lax`; optionally set `COOKIE_DOMAIN=.example.com`. Put `https://www.example.com` in `CLIENT_URL`.
- *Different sites* (e.g. `*.vercel.app` and `*.onrender.com`). This needs `COOKIE_SAMESITE=none` with `COOKIE_SECURE=true`. Some browsers block third-party cookies, so prefer one of the options above.

Health check for the load balancer: `GET /health`.
