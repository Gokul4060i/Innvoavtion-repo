# Brightnest web app

React front end for the Brightnest store. It has four areas:

- **Storefront**
- **Customer account**
- **Admin dashboard**
- **Employee workspace**

It talks to the Express API in [`../server`](../server/README.md). Everything is live data; there is no mock mode any more.

## Quick start

Requires Node.js 20.19+ and the API running on port 4000 (see the [root README](../README.md#quick-start-local)).

```bash
npm install
cp .env.example .env.local      # optional — defaults work for local development
npm run dev                     # http://localhost:5173
npm run build && npm run preview   # production build on http://localhost:4173
npm run lint
```

In `dev` and `preview`, Vite proxies `/api` and `/uploads` to `VITE_DEV_API_TARGET` (default `http://localhost:4000`). The browser therefore sees one origin and the session cookie is first-party. Both 5173 and 4173 must be listed in the server's `CLIENT_URL`; the server's `.env.example` already does this.

## Environment

Only `VITE_*` variables reach the browser, and they are baked into the public bundle. **Never put secrets here.** The Razorpay secret, database URL and JWT secret live only on the server.

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `/api/v1` | Same-origin path (recommended), or a full URL when the API is on another domain |
| `VITE_DEV_API_TARGET` | `http://localhost:4000` | Where the dev/preview proxy forwards `/api` and `/uploads` |
| `VITE_STORE_NAME`, `VITE_SUPPORT_EMAIL`, `VITE_SUPPORT_PHONE` | Brightnest defaults | Branding shown before settings load |
| `VITE_CURRENCY`, `VITE_LOCALE` | `INR`, `en-IN` | Price formatting |
| `VITE_PLAUSIBLE_DOMAIN`, `VITE_GA_MEASUREMENT_ID` | empty | Optional analytics, loaded only after consent |

The Razorpay **key id** is not configured here. The page fetches it from `GET /settings/public`, so switching from test to live keys only needs a server change.

## Deploying

**Storefront and API in one Vercel project:** run `npm run vercel:config` from the repository root. It writes the root `vercel.json`; see [docs/VERCEL.md](../docs/VERCEL.md).

**Storefront only, with the API hosted elsewhere:**

```bash
npm run hosting -- https://api.your-store.in   # writes vercel.json + netlify.toml for your API
npm run build                                   # outputs dist/
```

The generated config:
- proxies `/api`, `/uploads`, `/sitemap.xml` and `/robots.txt` to the API, so the session cookie stays first-party;
- sends link-preview bots (WhatsApp, Facebook, X, LinkedIn, Slack…) to the API's pre-rendered `/seo` pages;
- sets security headers (CSP, HSTS, frame protection, Referrer-Policy, Permissions-Policy);
- caches hashed assets for a year;
- falls back to `index.html` for app routes.

Edit `hosting.config.mjs` (not the generated files) to change headers, the bot list or the public pages. Full steps are in [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).

## SEO, sharing and analytics

- **Per-page metadata.** `useSeo()` (in `hooks/useDocumentTitle.js`) sets the title, description, canonical URL, Open Graph/Twitter tags and JSON-LD. Product pages emit `Product` structured data. Account, checkout, cart, auth and dashboard pages are `noindex`.
- **Default share image:** `public/og-default.png`.
- **Analytics** (`services/analytics.js`, `components/store/ConsentBanner.jsx`):
  - Set `VITE_PLAUSIBLE_DOMAIN` and/or `VITE_GA_MEASUREMENT_ID`.
  - Nothing loads until the visitor allows it, and Do Not Track / Global Privacy Control mean "no".
  - Events: page views (not account, checkout or dashboards), `view_item`, `add_to_cart`, `begin_checkout`, `purchase`. No personal data is sent.
  - "Cookie preferences" in the footer reopens the choice.
- **Campaign links.** `/?coupon=CODE` saves the code and applies it in the cart.

## Reliability

- **Error boundary.** A top-level boundary shows a friendly reload screen instead of a blank page.
- **New deploys.** After a deploy, a tab that requests a removed code chunk reloads once to pick up the new version.
- **Polling.** RTK Query refetches after reconnecting and pauses polling in background tabs (`setupListeners`).
- **Self-hosted fonts.** Fonts come from `@fontsource-variable/*`: no Google Fonts request, faster first paint, simpler CSP.

## How it talks to the API

- **`services/api.js`.** Holds the RTK Query base API.
  - Every request sends `credentials: 'include'`.
  - Responses are unwrapped from `{ data, meta }`; lists become `{ items, total, page, pages, ... }`.
  - A 401 triggers `auth/sessionExpired`, which clears the in-memory session.
  - `errorMessage()` and `fieldErrors()` turn API errors into toasts and per-field form errors.
- **Session.**
  - On boot the app calls `GET /auth/me`, and route guards wait until that resolves.
  - The user's role and permissions live only in Redux memory, and only as reported by the server. Nothing about roles is stored in `localStorage`.
  - Menus and guards use permissions to hide what a user can't do. **This is cosmetic.** The API enforces every rule itself.
- **Cart and wishlist** (`features/cart/useCart.js`, `features/wishlist/wishlistSlice.js`).
  - Guests keep `{ productId, variantId, quantity }` in `localStorage` and get prices from `POST /cart/quote`.
  - Signed-in customers use the server cart.
  - The guest cart and wishlist are merged into the account on sign-in or registration.
  - Totals shown anywhere come from the server.
- **Checkout** (`pages/store/CheckoutPage.jsx`).
  - The customer picks an address, shipping and payment method. The request sends only those choices plus a `checkoutKey`, so a double click can't create two orders.
  - For online payment, `hooks/useRazorpayPayment.js` loads Razorpay Checkout from `checkout.razorpay.com` with the server-created order, then sends the result to `POST /payments/razorpay/verify`. The order shows as paid only after the server confirms it.
  - Unpaid orders get a **Pay now** button while stock is still reserved.
- **Tables.** Admin lists use `DataTable` in `remote` mode. Search, filters, sorting and paging are sent to the API, so large tables stay fast.
- **Uploads.** The product and homepage image managers post to `POST /uploads/images` (multipart) and store the returned URL.

## Project structure

```
src/
  app/            Redux store, root App, toast slice
  components/
    ui/           design system: Button, Field/Input/Select, Badge, Modal/Drawer/ConfirmDialog, DataTable,
                  Tabs, Pagination, Skeleton/Empty/Error states, ProductImage, NotificationsBell …
    store/        Logo, ProductCard, CartDrawer
    dashboard/    chart components
  features/       one folder per domain: <domain>Api.js (RTK Query endpoints) + slices/hooks
    auth/ products/ categories/ cart/ wishlist/ customers/ orders/ (incl. returns)
    inventory/ employees/ tasks/ coupons/ reviews/ reports/ settings/
  layouts/        StoreLayout, AccountLayout, DashboardLayout (shared by admin + staff)
  pages/
    store/ auth/ account/      public + customer pages
    admin/                     admin dashboard (code-split)
    staff/                     employee workspace (code-split)
  routes/         AppRoutes, guards, navigation config (permission per menu item)
  services/api.js RTK Query base API
  hooks/ utils/ validations/
```

## Stack

React 19 + Vite · Tailwind CSS v4 · React Router 7 · Redux Toolkit + RTK Query · React Hook Form + Zod · Lucide icons · Recharts · Framer Motion.

## Checked before hand-off

Phase 3 results are in [docs/TEST_REPORT.md](../docs/TEST_REPORT.md). In short, all of this ran against an HTTPS production rehearsal with the CSP enforced:
- a crawl of every route as 7 roles at 390, 768 and 1366 px: no console errors, failed calls, overflow or dead links;
- 27 customer, staff and admin journey steps;
- the consent checks;
- the smoke test.
