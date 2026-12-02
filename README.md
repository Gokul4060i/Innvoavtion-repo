# Brightnest

E-commerce platform for a household cleaning products brand: a website, Android and iOS apps, and one API. It has four areas:

- **Storefront**
- **Customer accounts**
- **Admin dashboard**
- **Employee workspace**

Customers can browse and buy. Owners manage the catalogue, stock, orders, staff and settings. Employees see only the modules their role allows.

```
brightnest/
├── client/                    React 19 + Vite storefront, customer account, admin dashboard, employee workspace
│   ├── src/                   app/, components/, features/ (RTK Query per domain), layouts/, pages/, routes/, services/, hooks/, utils/, validations/
│   ├── public/                favicon, share image (og-default.png), touch icon
│   ├── hosting.config.mjs     security headers (CSP…), bot list, public pages — single source for hosting rules
│   ├── scripts/hosting.mjs    `npm run vercel:config` (root) → ../vercel.json · `npm run hosting -- https://api-host` → client/vercel.json + netlify.toml
│   └── .env.example
├── mobile/                    Customer app for Android + iOS (Expo SDK 58 / React Native, Expo Router): see docs/MOBILE.md
│   ├── src/app/               screens (file-based routes): tabs Home · Shop · Cart · Account, product, checkout, orders…
│   ├── src/lib/               API (shared endpoints + bearer token), session (secure store), guest cart, Razorpay (native/web)
│   └── eas.json, app.json     EAS Build profiles and app identity (in.brightnest.shop)
├── packages/shared/           Code used by both the website and the app (no dependencies): endpoints, validation,
│                              formatting, cart/order rules, Razorpay options, brand colours
├── server/                    Express 5 + MongoDB (Mongoose) REST API under /api/v1
│   ├── src/                   config/, middleware/, models/, modules/<area>/ (routes), services/ (business logic), utils/
│   │   ├── server.js          long-running entry (Render/Docker/local): app.listen + job timers
│   │   └── vercel.js          Vercel Function entry: no listener, cached DB connection
│   ├── scripts/               seed.js, sync-indexes.js, check-env.js, backup.sh, restore.sh, generate-load-data.js
│   ├── tests/                 Vitest + Supertest integration tests (in-memory MongoDB replica set)
│   ├── Dockerfile, .dockerignore
│   ├── API.md                 endpoint reference
│   ├── .env.example           all variables (local / Render / Docker)
│   └── vercel.env.example     the Vercel variables, per environment
├── api/index.js               Vercel Function → server/src/vercel.js
├── vercel.json                Vercel project config (storefront + API in one project), generated
├── e2e/                       Playwright browser tests (real build + real API + throwaway DB + Razorpay simulator): `cd e2e && npm test`
├── docs/                      deployment, operations, launch checklist, guides, audit, test report
├── scripts/smoke-test.mjs     production smoke test (no dependencies)
└── render.yaml                Render blueprint for the API
```

| Doc | What's in it |
|---|---|
| [docs/GOOGLE_SIGN_IN.md](docs/GOOGLE_SIGN_IN.md) | Sign in with Google (website + apps): how accounts are matched safely, Google Cloud set-up, configuration, tests |
| [docs/MOBILE.md](docs/MOBILE.md) | **Android/iOS app**: how code is shared, mobile sign-in and security, running locally, EAS builds and store submission, payments, what was tested, open store requirements |
| [docs/VERCEL.md](docs/VERCEL.md) | **Vercel + Atlas**: compatibility, architecture decision, Atlas least-privilege set-up, GitHub, exact dashboard settings, env per environment, payments gating, test checklist, troubleshooting |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Step-by-step: Atlas → API (Render/Docker) → storefront (Vercel/Netlify) → domain/HTTPS → Razorpay → email → smoke test |
| [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) | Production launch checklist, manual end-to-end checks and acceptance sign-off |
| [docs/EXTERNAL_ACCOUNTS.md](docs/EXTERNAL_ACCOUNTS.md) | Every account and credential you must set up yourself |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Backups and restore, monitoring and alerts, incident runbook, capacity |
| [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | Store owner setup: business, tax, shipping, payments, team, catalogue, marketing, reports |
| [docs/EMPLOYEE_ONBOARDING.md](docs/EMPLOYEE_ONBOARDING.md) | Inviting staff, and how packing, inventory and support work |
| [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | Phase 3 audit: findings, fixes, remaining risks |
| [docs/TEST_REPORT.md](docs/TEST_REPORT.md) | What was tested, results, load test numbers, unresolved items |
| [server/README.md](server/README.md) | API setup, environment, seeding, tests |
| [server/API.md](server/API.md) | Every endpoint with its access rule, request body and response format |
| [client/README.md](client/README.md) | Front-end setup, structure, how it talks to the API |

## Quick start (local)

Requirements:

- Node.js 20.19+ (22 LTS recommended)
- A MongoDB **replica set**: a free MongoDB Atlas cluster, or a local one (see [server/README.md](server/README.md#database)). Checkout, payments and stock use transactions, which need a replica set.

```bash
# 1. API
cd server
npm install
cp .env.example .env        # set MONGODB_URI, JWT_SECRET, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_DEMO_PASSWORD
npm run seed -- --demo      # roles, settings, catalogue, your admin account, plus demo staff/customers/orders
npm run dev                 # http://localhost:4000  (health: /health)

# 2. Web app (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173 — /api and /uploads are proxied to :4000

# 3. Mobile app (optional, third terminal) — see docs/MOBILE.md for emulator/phone addresses
cd mobile
npm install
cp .env.example .env        # EXPO_PUBLIC_API_BASE_URL (Android emulator: http://10.0.2.2:4000/api/v1)
npx expo start              # a = Android emulator, i = iOS simulator, or scan the QR code with Expo Go
```

Sign in with the account you configured:

- **Owner:** `SEED_ADMIN_EMAIL`, at `/staff/login`.

With `--demo`, these accounts all use `SEED_DEMO_PASSWORD`:

| Who | Email | Signs in at | Sees |
|---|---|---|---|
| Store manager | `suresh@brightnest.example` | `/staff/login` | Admin dashboard without employees, roles or settings |
| Fulfilment | `priya@brightnest.example` | `/staff/login` | Order queue, pack and dispatch, own tasks |
| Inventory | `arjun@brightnest.example` | `/staff/login` | Stock levels, adjustments, own tasks |
| Support | `meera@brightnest.example` | `/staff/login` | Tickets, returns, own tasks |
| Customer | `ananya.iyer@example.com` (and other `@example.com` customers) | `/login` | Own orders, addresses, returns, reviews |

Demo data is for local testing only. **Never run `--demo` against production.**

## What needs external credentials

The app runs fully without any of these.

| Service | Needed for | Without it | Env vars (server) |
|---|---|---|---|
| **MongoDB Atlas** (or any replica set) | All data | Required: the API won't start | `MONGODB_URI` |
| **Razorpay** (test or live keys) | Online payments (UPI, cards, netbanking) and refunds | Checkout offers Cash on Delivery only. The "Pay online" option is hidden and the API refuses `paymentMethod: razorpay`. | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| **SMTP** (any provider, e.g. Brevo, SES, Postmark, Gmail app password) | Password reset links, staff invitations, order emails, ticket replies | Emails are not sent. In development their text, including reset links, is printed to the API log. In production nobody can reset a password or accept a staff invite. | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` |

The full list of accounts to create (hosting, domain, email, monitoring…) is in [docs/EXTERNAL_ACCOUNTS.md](docs/EXTERNAL_ACCOUNTS.md). Razorpay setup is described in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#6-razorpay). Secret keys live only in the server's `.env`. The browser only ever receives the public **key id**.

## Security model (summary)

- **Sessions.** On the website, an httpOnly, SameSite cookie holds a signed JWT with only the user id, a session id and a token version. The mobile apps use a separate bearer token instead:
  - it can be issued to customers only;
  - it is kept in the iOS Keychain or Android Keystore;
  - it has its own audience, so it can't be swapped with a web cookie;
  - it is revoked by the same rules. Role and permissions are re-read from MongoDB on every request. Signing out revokes that session on the server; changing a password, signing out everywhere, blocking a customer or disabling an employee revokes all their sessions immediately.
- **Authorization lives on the server.**
  - Every admin and staff endpoint checks a permission key.
  - Customers can only reach their own orders, addresses, returns, reviews and notifications; another user's id returns 404.
  - Employee-only modules check the permissions of the employee's role.
  - Three admin-only permissions can't be given to staff roles: employees, roles and settings.
  - The front end's menus and guards are for convenience only.
- **Money and stock are computed on the server.**
  - Prices, discounts, shipping, COD fees and totals are recalculated from the database at checkout. Request-body values are ignored.
  - Stock is reserved with conditional atomic updates inside a transaction, so concurrent checkouts can't oversell.
  - Coupon usage limits are enforced atomically.
- **Payments.**
  - Razorpay orders are created on the server.
  - The browser callback is verified by HMAC signature and cross-checked with the Razorpay API before an order is marked paid.
  - Webhooks are signature-checked and idempotent: each event is processed once and retried on failure.
  - Card data never touches this server.
- **Hardening.**
  - Input is validated with Zod and `$`/dotted keys are stripped (NoSQL injection).
  - Helmet headers, CORS restricted to `CLIENT_URL`, and an Origin check on state-changing requests (CSRF).
  - Rate limits on the API, login and password reset.
  - Bcrypt password hashing.
  - Uploads are checked by file signature (JPEG, PNG or WebP; no SVG), re-encoded to resized WebP (metadata stripped, decompression bombs refused) and saved under random names.
  - The storefront is served with a strict Content-Security-Policy, HSTS and anti-framing headers.
  - Structured logs (pino) with secrets redacted, and an append-only audit log of staff actions.
- **Secrets.** `.env` files are git-ignored. Each app ships a `.env.example`, and the API refuses to start in production with an insecure configuration (placeholder JWT secret, insecure cookies, Razorpay keys without a webhook secret).

## Tests

```bash
cd server && npm test                 # integration tests against a throwaway in-memory MongoDB replica set
cd client && npm run lint && npm run build
cd e2e && npm install && npm test   # browser tests incl. simulated Razorpay payments (needs MONGOMS_SYSTEM_BINARY if no mongod download)
node scripts/smoke-test.mjs --store https://your-store --api https://your-api   # after each deploy
```

Results, browser journeys, load tests and the backup drill are in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Deploying

**Vercel:** follow [docs/VERCEL.md](docs/VERCEL.md). Read §2 first: Atlas must not be opened to `0.0.0.0/0`, so either everything runs on Vercel with the Static IPs add-on (one project, root `vercel.json`), or the storefront runs on Vercel and the API on Render.

**Other hosts:** follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), then [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md). In short: MongoDB Atlas (Flex/M10) → API on Render (`render.yaml`) or Docker → storefront on Vercel or Netlify (`npm run hosting -- https://<api>` generates the config) → custom domain → Razorpay webhook → SMTP → `node scripts/smoke-test.mjs`.
