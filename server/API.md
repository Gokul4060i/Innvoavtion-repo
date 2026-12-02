# Brightnest API reference (v1)

Base URL: `/api/v1` (for example `http://localhost:4000/api/v1`). All bodies are JSON unless noted. Every rule below is enforced on the server; the web client only mirrors it for a better UI.

## Conventions

### Authentication

- Signing in sets an **httpOnly cookie** `bn_session` that holds a signed JWT. JavaScript can't read it, so no token is ever kept in `localStorage`. Browsers send it automatically. Use `credentials: 'include'` if the client runs on another origin.
- The token holds only the user id and a token version. **Role, status and permissions are loaded from the database on every request**, so changing a role, blocking an account or disabling an employee takes effect immediately.
- Logging out of all devices, changing or resetting a password, or blocking or disabling the account bumps the token version. That revokes every existing session.

#### Mobile apps (bearer tokens)

The customer apps (`mobile/`) can't rely on cookies, so they use bearer tokens:

1. They send `X-Brightnest-Client: mobile` with `/auth/login`, `/auth/register` or `/auth/reset-password`.
2. The response is `{ user, token, expiresInDays }`, and **no cookie is set**.
3. Later requests send `Authorization: Bearer <token>`.

How these tokens are protected:
- **Separate audience.** Tokens use `brightnest-mobile`, so a web cookie can't be used as a bearer token and a bearer token can't be used as a cookie.
- **Customers only.** Staff accounts get `403 STAFF_USE_WEBSITE`.
- **Lifetime.** Tokens last `MOBILE_SESSION_DAYS` (default 30).
- **Same revocation as cookies.** `POST /auth/logout` revokes that token. A password change returns a fresh token for the calling device and signs out every other one. Blocking an account takes effect on the next request.
- **Cookies are ignored.** When an `Authorization: Bearer` header is present, the request is authenticated by that token alone.

#### Sign in with Google

`POST /auth/google` with `{ credential, cart? }`. The `credential` is the Google ID token from Google Identity Services or the Google Sign-In SDK.
- **Customers only.** Staff get `403 STAFF_USE_PASSWORD`.
- **Same response as `/auth/login`:** a cookie for the website, or `{ user, token }` with `X-Brightnest-Client: mobile`. The status is 201 when a new account was created.
- **Errors:**
  - `401 INVALID_GOOGLE_TOKEN`
  - `403 GOOGLE_EMAIL_UNVERIFIED`
  - `409 GOOGLE_LINK_REQUIRES_PASSWORD`: the email has an account, but Google isn't authoritative for that address
  - `409 GOOGLE_ACCOUNT_MISMATCH`: the email is linked to another Google account
  - `404 GOOGLE_DISABLED`: `GOOGLE_CLIENT_ID` is not set
- **Related fields:** `GET /settings/public` returns `auth.googleClientId`; `GET /users/me` returns `signInMethods`.

The full rules are in [docs/GOOGLE_SIGN_IN.md](../docs/GOOGLE_SIGN_IN.md).

### CSRF protection

State-changing requests (`POST/PUT/PATCH/DELETE`) must carry an `Origin` header that matches `CLIENT_URL`. Browsers add it automatically.

Two kinds of request are exempt:
- **The Razorpay webhook**, because it has its own signature check.
- **Bearer-token requests from the apps.** CSRF relies on cookies the browser attaches automatically, and these requests carry none. A cross-site page also can't add an `Authorization` header without a CORS preflight, which the API refuses for unknown origins.

### Access levels used below

| Label | Meaning |
|---|---|
| Public | No session needed |
| Signed in | Any active account |
| Customer | `role = customer`; only ever sees their own records |
| Staff | Admin or employee |
| Admin | Owner/admin only (manages employees, roles, settings) |
| `perm.a` / `perm.b` | Admin, or an employee whose staff role grants **any** of the listed permissions |

Permission keys: `dashboard.view`, `products.view`, `products.manage`, `categories.manage`, `content.manage`, `orders.view`, `orders.manage`, `orders.process`, `inventory.view`, `inventory.update`, `customers.view`, `customers.manage`, `returns.manage`, `support.manage`, `reviews.moderate`, `coupons.manage`, `reports.view`, `audit.view`, `tasks.view`. Three keys can never be given to a staff role: `employees.manage`, `roles.manage` and `settings.manage`. They belong to admins only.

### Responses

```jsonc
// single resource
{ "data": { ... } }
// list
{ "data": [ ... ], "meta": { "page": 1, "limit": 20, "total": 134, "pages": 7 } }
// error
{ "error": { "code": "VALIDATION_ERROR", "message": "Please fix the highlighted fields.", "details": [{ "path": "email", "message": "Enter a valid email" }] } }
```

Common error codes:

| Status | Codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST`, `BAD_ID`, `BAD_JSON`, `UPLOAD_ERROR`, `UNSUPPORTED_FILE`, `IMAGE_TOO_SMALL`, `COUPON_INVALID`, `INVALID_TOKEN`, `INVALID_SIGNATURE`, `PAYMENT_MISMATCH`, `AMOUNT_MISMATCH` |
| 401 | `UNAUTHENTICATED` (no or expired session), `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN` (also returned when the request Origin is not allowed), `ACCOUNT_BLOCKED`, `ACCOUNT_INACTIVE` |
| 404 | `NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 409 | `CONFLICT`, `DUPLICATE`, `EMAIL_TAKEN`, `INSUFFICIENT_STOCK`, `PRICE_CHANGED`, `INVALID_TRANSITION`, `NOT_CANCELLABLE`, `PAYMENT_REQUIRED`, `PAYMENT_NOT_CAPTURED`, `ALREADY_REVIEWED`, `ROLE_IN_USE`, `CATEGORY_IN_USE`, `IN_PROGRESS` |
| 413 | `PAYLOAD_TOO_LARGE` (JSON body) |
| 422 | `UNPROCESSABLE`, `COD_UNAVAILABLE`, `COD_LIMIT`, `CART_EMPTY`, `ITEM_UNAVAILABLE`, `ONLINE_PAYMENT_UNAVAILABLE`, `NOT_RETURNABLE`, `RETURN_WINDOW_CLOSED`, `RETURN_QUANTITY` (business rule failed) |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL` (generic message; details only in the server log), `WEBHOOK_FAILED` |
| 502 / 503 | `PAYMENT_GATEWAY_UNAVAILABLE` (Razorpay unreachable; nothing was reserved or charged), `ONLINE_PAYMENT_UNAVAILABLE` (gateway not configured) |

Records the caller isn't allowed to see return **404, not 403**. This avoids revealing which ids exist.

### Lists and money

- **Pagination:** `?page=1&limit=20` (limit capped at 100). Most staff lists also accept `q` (search) and `sort`.
- **Money:** amounts are whole rupees (integers). Razorpay amounts are converted to paise on the server only.

### Not trusted from the browser

Prices, discounts, tax, shipping, COD fees, totals, stock levels, roles, permissions, order ownership and payment status are **never** read from a request body. The server computes them from the database.

---

## Auth — `/auth`

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/auth/register` | Public · rate limited | `{ name, email, password, phone?, marketingOptIn?, cart? }`. Password: 8–128 characters with at least one letter and one number. Always creates a **customer**; any `role` field is ignored. `cart` is the guest cart to merge. |
| POST | `/auth/login` | Public · rate limited per IP + email | `{ email, password, cart? }` → `{ user }` and sets the cookie. A wrong email or password gives the same `INVALID_CREDENTIALS` error, and a dummy bcrypt compare keeps response times equal. Blocked or disabled status is revealed only after a correct password. |
| POST | `/auth/logout` | Signed in | Revokes this session on the server (a copied cookie stops working) and clears the cookie. Other devices stay signed in. 204. |
| POST | `/auth/logout-all` | Signed in | Revokes every session for the account. 204. |
| GET | `/auth/me` | Public | `{ user }`, or `{ user: null }` when signed out. `user` includes `role`, `permissions`, `staffRole`. |
| POST | `/auth/forgot-password` | Public · rate limited | `{ email }`. Always 202 so it can't be used to check which emails exist. Emails a one-time link (30 min). |
| POST | `/auth/reset-password` | Public · rate limited | `{ token, password }`. Also used to activate staff invitations. Revokes old sessions. |
| POST | `/auth/change-password` | Signed in | `{ currentPassword, newPassword }`. Revokes other sessions and re-issues the cookie. |

## Account — `/users`, `/addresses`, `/notifications`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/users/me` | Signed in | Profile |
| PATCH | `/users/me` | Signed in | `{ name, phone?, marketingOptIn? }`. Email and role can't be changed here. |
| GET | `/users/me/summary` | Customer | Account overview: order count, active order count, latest active order, saved-address count |
| GET / POST | `/addresses` | Customer | Own addresses. One may be `isDefault`. |
| PUT / DELETE | `/addresses/:id` | Customer | Another user's id → 404 |
| GET | `/notifications` | Signed in | Own notifications. `meta.unread`. |
| POST | `/notifications/read` | Signed in | `{ ids? }`. Omit `ids` to mark all read. |

## Catalogue — `/categories`, `/products`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/categories` | Public | Active categories with product counts |
| POST / PUT / DELETE | `/categories[/:id]` | `categories.manage` | Delete is refused (409 `CATEGORY_IN_USE`) while products use the category |
| GET | `/products` | Public | Active products only. Query: `q, category, sort (featured, newest, price-asc, price-desc, rating), minPrice, maxPrice, inStock, minRating, featured, ids, page, limit`. Live stock is joined per variant. |
| GET | `/products/slug/:slug` | Public | Product detail |
| GET | `/products/admin/list` | `products.view` / `products.manage` | Includes drafts and archived products |
| GET | `/products/admin/:id` | `products.view` / `products.manage` | |
| POST | `/products` | `products.manage` | Product with `variants[]`: `{ label, sku, price, compareAtPrice?, initialStock?, lowStockThreshold? }`. Creates inventory records. SKUs must be unique. |
| PUT | `/products/:id` | `products.manage` | Variant stock is **not** editable here; use inventory adjustments. |
| PATCH | `/products/:id/status` | `products.manage` | `{ status: active, draft or archived }` |
| DELETE | `/products/:id` | `products.manage` | Soft delete (archived) so order history keeps working |

## Uploads — `/uploads`

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/uploads/images` | `products.manage` / `content.manage` | `multipart/form-data`, field `file`. JPEG, PNG or WebP only, checked by file signature rather than extension; SVG is refused. Max `MAX_UPLOAD_MB` (400 `UPLOAD_ERROR`). Images under 200×200 (`IMAGE_TOO_SMALL`), over 40 MP or undecodable (`UNSUPPORTED_FILE`) are refused. The image is re-encoded to WebP at 1600 px and 600 px, with metadata stripped. → `{ url: "/uploads/<id>-lg.webp", thumbUrl: "/uploads/<id>-sm.webp", width, height, size, type }` |

Uploaded files are served from `/uploads/*` (outside `/api`) as static files: no directory index, dotfiles denied, `X-Content-Type-Options: nosniff` from Helmet, 30-day immutable cache.

## Inventory — `/inventory`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/inventory` | `inventory.view` | One row per variant. Query: `q, level (ok, low, out), categoryId, sort (±stock, ±sku, ±product), page, limit`. `meta.summary` has totals. |
| POST | `/inventory/:variantId/adjust` | `inventory.update` | `{ type: restock, adjustment, damage or return, quantity, note }`. Quantity is a non-zero integer and may be negative; `note` is required for the audit trail. Atomic; stock can never go below 0 (409 `INSUFFICIENT_STOCK`). Writes a stock movement and an audit entry. |
| PATCH | `/inventory/:variantId/threshold` | `inventory.update` | `{ lowStockThreshold }` |
| GET | `/inventory/movements` | `inventory.view` | Stock ledger. Query: `q, type, page, limit`. |

## Cart, wishlist and quotes — `/cart`, `/wishlist`

The cart is stored on the server for signed-in customers. Guests keep `{ productId, variantId, quantity }` lines in the browser and ask the server to price them.

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/cart/quote` | Public | `{ items[], couponCode?, shippingMethod?, paymentMethod? }` → server-priced lines, `subtotal, discount, shipping, codFee, tax, taxLabel, taxInclusive, total, hasIssues`. Never creates anything. |
| GET | `/cart` | Customer | Priced cart. Query: `shippingMethod, paymentMethod`. Lines show live price and stock problems. |
| POST | `/cart/items` | Customer | `{ productId, variantId, quantity }`. Quantity is capped by available stock. |
| PATCH / DELETE | `/cart/items/:variantId` | Customer | `{ quantity }` |
| DELETE | `/cart` | Customer | Clear |
| POST | `/cart/merge` | Customer | `{ items[] }`. Guest cart → account. |
| PUT / DELETE | `/cart/coupon` | Customer | `{ code }`. Checks dates, minimum order, total uses and per-customer limit. |
| GET | `/wishlist` | Customer | Products |
| POST / DELETE | `/wishlist/:productId` | Customer | |
| POST | `/wishlist/merge/ids` | Customer | `{ ids[] }` |

## Orders — `/orders`

Status flow: `pending → processing → packed → shipped → delivered`. Cancellation is possible before shipping. `returned` is set once a full return is refunded.

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/orders` | Customer | Checkout. Body `{ addressId, shippingMethod, paymentMethod: razorpay or cod, notes?, checkoutKey? }`; see details below. → 201 `{ order, payment }`. |
| GET | `/orders/mine` | Customer | Own orders, paginated |
| GET | `/orders/mine/:id` | Customer | Own order with timeline. Another customer's id → 404. |
| POST | `/orders/mine/:id/cancel` | Customer | `{ reason? }`. Allowed while status is in the `returns.customerCancelStatuses` setting. Stock is restored and the coupon use released. Paid online orders are refunded through Razorpay. |
| GET | `/orders` | `orders.view` | All orders. Query: `q, status, paymentStatus, paymentMethod, from, to, sort, page, limit`. |
| GET | `/orders/queue` | `orders.process` | Fulfilment queue: orders in `pending`, `processing` or `packed`, oldest first. Optional `?status=`. Without `orders.manage`, only orders that are unassigned or assigned to the caller. Unpaid online orders appear but can't be moved to processing. |
| GET | `/orders/:id` | `orders.view` / `orders.process` | Staff with only `orders.process` can open active orders (pending to shipped) that are unassigned or theirs; anything else → 404 |
| POST | `/orders/:id/status` | `orders.manage` / `orders.process` | `{ status, courier?, trackingNumber?, note? }`; see details below |
| POST | `/orders/:id/cancel` | `orders.manage` | `{ reason }`. Restocks; refunds online payments. |
| POST | `/orders/:id/assign` | `orders.manage` / `orders.process` | `{ userId \| null }`. The assignee must be an active admin or have `orders.process`/`orders.manage`. Process-only staff may only claim an unassigned order for themselves, or release their own (`userId: null`). |
| POST | `/orders/:id/notes` | Staff with `orders.view` / `orders.process` | `{ text }`. Internal notes, never shown to the customer. |

**Checkout (`POST /orders`):**

- Uses the server cart only.
- Re-prices everything and reserves stock atomically inside a MongoDB transaction. If two buyers race for the last unit, exactly one succeeds; the other gets 409 `INSUFFICIENT_STOCK`.
- `checkoutKey` makes retries idempotent: the same key returns the original order with `replayed: true`.
- For COD, `payment` is null and the order goes straight to `processing`.
- For Razorpay, `payment` holds `{ keyId, providerOrderId, amount (paise), currency, prefill }` for Razorpay Checkout. The order stays `pending` with stock reserved for `PAYMENT_RESERVATION_MINUTES`.

**Status changes (`POST /orders/:id/status`):**

- Only valid transitions are allowed (409 `INVALID_TRANSITION`).
- An online order can't reach `processing` until payment is verified.
- `shipped` requires `courier` and `trackingNumber`. If the courier has a tracking link in Settings, `trackingUrl` is stored on the order and used in the dispatch email.
- Fulfilment staff automatically claim the order. They can't act on an order assigned to someone else.
- The customer is notified.

## Payments — `/payments`, `/webhooks`

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/payments/razorpay/verify` | Customer (own order) | `{ orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature }`; see below. → updated order. |
| GET | `/payments/razorpay/intent/:orderId` | Customer (own order) | Re-open Checkout for an unpaid order that is still reserved |
| POST | `/payments/:orderId/retry-refund` | `orders.manage` | Retry a refund that failed at the gateway |
| POST | `/api/v1/webhooks/razorpay` | Razorpay only | Raw body. Header `X-Razorpay-Signature` is checked against `RAZORPAY_WEBHOOK_SECRET`. Handles `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`. |

**Verify (`POST /payments/razorpay/verify`):**

- Checks the HMAC-SHA256 signature using the server secret.
- Fetches the payment from Razorpay to confirm it was captured and the amount matches.
- Only then marks the order paid and moves it to `processing`.
- The browser's "success" callback alone never marks anything paid.

**Webhook (`/api/v1/webhooks/razorpay`):**

- Each event id is stored with a unique index, so redeliveries are acknowledged without processing twice.
- If processing fails, the record is removed and the endpoint returns 500, so Razorpay retries.
- Capturing is idempotent, so the verify call and the webhook can arrive in any order.

**Other payment rules:**

- A payment that arrives after an order was cancelled is refunded automatically.
- Before releasing an expired reservation, the background job checks the gateway for a late capture.
- Card details never reach this server; Razorpay Checkout collects them.

## Returns — `/returns`

Return status flow: `requested → approved → received → refunded`. A return can be `rejected` while it is `requested` or `approved`.

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/returns/mine` | Customer | Own return requests |
| POST | `/returns` | Customer | `{ orderId, items: [{ variantId, quantity }], reason, details?, resolution: refund or replacement }`. Only for own delivered orders within `returns.windowDays`. Quantities can't exceed what was bought minus what was already returned. |
| GET | `/returns` | `returns.manage` / `orders.manage` | Query: `status, scope (mine, unassigned, open, closed, all), q` |
| POST | `/returns/:id/assign` | `returns.manage` / `orders.manage` | `{ userId \| null }` |
| POST | `/returns/:id/status` | `returns.manage` / `orders.manage` | `{ status, restock?, note? }`. `received` with `restock` puts items back in stock. `refunded` refunds online payments through Razorpay; COD refunds are recorded as manual. |

## Marketing — `/coupons`, `/reviews`, `/content`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET / POST | `/coupons` | `coupons.manage` | `{ code, description, type: percent, fixed or free_shipping, value, minOrder, usageLimit?, perCustomerLimit? (default 1), startsAt, endsAt?, active }` |
| PUT / DELETE | `/coupons/:id` | `coupons.manage` | Orders keep a snapshot of the code and discount, so deleting a coupon doesn't change past orders. Set `active: false` to pause one instead. |
| GET | `/reviews/product/:productId` | Public | Approved reviews with rating breakdown |
| GET | `/reviews/mine` | Customer | |
| POST | `/reviews` | Customer | `{ productId, rating 1–5, title, body }`. Requires a delivered order containing the product. One review per product per customer. Starts as `pending` and is published once a moderator approves it. |
| GET | `/reviews` | `reviews.moderate` | Query: `status, rating, q`. `meta.counts`. |
| PATCH / DELETE | `/reviews/:id` | `reviews.moderate` | `{ status: approved, rejected or pending }`. Product rating and count are recalculated from approved reviews. |
| GET | `/content/home` | Public | Homepage hero (including `imageUrl`, `imageLeftUrl`, `imageRightUrl` and their `*Alt` text), `rooms`, banners, featured products |
| PUT | `/content/home` | `content.manage` | |

## Staff and operations — `/employees`, `/roles`, `/tasks`, `/support`, `/activity`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/employees` | `employees.manage` / `orders.manage` / `returns.manage` | Admins get the full list. Managers get a directory (name, role, status) for assigning work, without contact details. |
| GET | `/employees/:id` | Staff | Non-admins can only open their own profile |
| POST | `/employees` | Admin | `{ name, email, phone?, title, roleId, status }`. Creates an **invited** account and emails a set-password link (72 h). No password is chosen by the admin. |
| PUT | `/employees/:id` | Admin | Changing role or status takes effect on the next request. Disabling revokes sessions. |
| DELETE | `/employees/:id` | Admin | Disables the account and keeps its history |
| POST | `/employees/:id/resend-invite` | Admin | |
| GET | `/roles/permissions` | Staff | Permission catalogue (for UI labels) |
| GET | `/roles` | `roles.manage` / `employees.manage` | |
| POST / PUT / DELETE | `/roles[/:id]` | Admin | Admin-only permission keys are refused. Delete is refused while employees hold the role. |
| GET | `/tasks` | Staff | Non-managers see only tasks assigned to them |
| GET | `/tasks/:id` | Staff | Same rule; otherwise 404 |
| POST | `/tasks` | `employees.manage` / `orders.manage` | `{ title, description?, type, assigneeId, priority, dueAt, relatedType?, relatedId? }`. The assignee is notified. |
| PATCH | `/tasks/:id` | Staff | `{ status?, note? }`. Only the assignee or a manager can update a task. |
| POST | `/support/contact` | Public | `{ name, email, subject, message }` → support ticket. Linked to the account when signed in. |
| GET | `/support/tickets` | `support.manage` | Query: `status (open, pending or resolved), q` |
| POST | `/support/tickets/:id/assign` | `support.manage` | |
| POST | `/support/tickets/:id/reply` | `support.manage` | `{ text?, status? }`. A reply is emailed to the customer. |
| GET | `/activity` | Staff | The caller's own audit trail |

## Admin — `/users/customers`, `/settings`, `/audit-log`, `/reports`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/users/customers` | `customers.view` | Query: `q, status, marketing, sort, page, limit` |
| GET | `/users/customers/:id` | `customers.view` | Profile, addresses, recent orders, stats |
| PATCH | `/users/customers/:id/status` | `customers.manage` | `{ status: active or blocked }`. Blocking revokes sessions immediately. |
| GET | `/settings/public` | Public | Storefront-safe subset: store contact details, business/invoice details (legal name, GSTIN, address, state, grievance officer), shipping rates and courier names, enabled delivery zones, payment options, return window, tax mode, Razorpay **key id** only (never the secret) |
| GET | `/settings` | `settings.manage` (admin) | |
| PUT | `/settings/:section` | `settings.manage` (admin) | Section is `business` (incl. `state`, `grievanceName`, `grievanceEmail`), `shipping` (incl. `couriers: [{ name, trackingUrl }]`, where the https link may contain `{tracking}`), `tax` (`enabled, label, pricesIncludeTax, defaultRate, shippingRate`), `payment` or `returns` |
| GET | `/audit-log` | `audit.view` | Append-only log of staff actions (who, what, before and after, IP). Query: `q, entity, actorId, page, limit`. |
| GET | `/reports/dashboard` | `dashboard.view` | `?days=7, 30 or 90`. KPIs, revenue chart, recent orders, low stock. |
| GET | `/reports/sales` | `reports.view` | `?from&to` (max 366 days). Revenue, orders, average order value, top products. |
| GET | `/reports/products` | `reports.view` | `?from&to[&format=csv]`. Units, orders, revenue, returns, return rate and current stock per variant, including variants with no sales. |
| GET | `/reports/coupons` | `reports.view` / `coupons.manage` | `?from&to[&format=csv]`. Orders, unique customers, discount given, revenue and average order per coupon. |
| GET | `/reports/inventory.csv` | `inventory.view` | Stock snapshot with levels and stock value |
| GET | `/reports/customers.csv` | `customers.manage` | Customer list (personal data). Every export is written to the audit log. |
| GET | `/reports/orders.csv` | `reports.view` | `?from&to`. Streamed CSV. Cells starting with `= + - @` are escaped to prevent spreadsheet formula injection. |

## Health

- `GET /health`: liveness → `{ status: "ok", db: "up" | "down", version }`. `version` is the deployed commit when the host provides it.
- `GET /health/ready`: readiness. Pings MongoDB; 200 `{ status: "ready", version, uptimeSeconds }` or 503 when the database is unreachable. Point uptime monitors and load balancers here.

## SEO (outside `/api`, public, cached)

| Path | Notes |
|---|---|
| `GET /robots.txt` | Allows the store and blocks private areas (`/admin`, `/staff`, `/account`, `/checkout`, …). Points to the sitemap at `STORE_URL`. |
| `GET /sitemap.xml` | Static pages, active categories and active products, with `lastmod` and product images |
| `GET /seo/products/:slug` | Pre-rendered HTML with title, description, canonical URL, Open Graph/Twitter tags, price and `Product` JSON-LD. For link-preview bots, routed by the storefront host. Unknown or draft products → 404 with `noindex`. |
| `GET /seo/<page>` | The same for home, shop and info pages; private paths get `noindex` |

These have their own limit of 120 requests per minute per IP.
