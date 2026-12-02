# Admin guide (store owner)

Sign in at **`/staff/login`** with the account created by `npm run seed`.

**First-day setup:**
1. Business details and GST.
2. Shipping and couriers.
3. Payments.
4. Your team.
5. Products and stock.
6. Policies.
7. A test order.

## 1. First sign-in

1. **Change the seeded password.** Your initials (top right) → *Profile* → *Password*. This signs you out on other devices.
2. **Admin → Settings → Business:**
   - **Store name, legal name and support email/phone.** These appear on invoices and in emails.
   - **GSTIN.** Once it's set, invoices are titled "Tax invoice".
   - **Registered address.**
   - **State (place of supply).** Invoices show CGST + SGST for buyers in this state and IGST for everyone else.
   - **Low-stock threshold.** The default for new SKUs.

## 2. Tax — Settings → Tax

- **Charge tax.** Turn off only if you're not GST-registered.
- **Product prices include tax** (on by default, as is normal for Indian retail).
  - On: the shown price is final, and invoices and receipts show "Includes ₹X GST".
  - Off: tax is added at checkout.
- **Default rate** (18%), and the **shipping & COD fee rate**.
- **Per product:** set a different GST rate and the **HSN code** in the product form (*Tax* panel). Leave the rate empty to use the default.
- Changes apply to new orders only; past orders keep the tax they were placed with.
- Check rates and HSN codes with your accountant.

## 3. Shipping — Settings → Shipping

- **Rates.** Free-shipping threshold, standard flat rate, express rate, processing days. These are shown on the Shipping page and used by the server to price every order.
- **Couriers.** These are the options staff pick from at dispatch.
  - Add each courier's tracking link with `{tracking}` where the number goes, e.g. `https://www.yourcourier.com/track/{tracking}`. Check the exact format on the courier's website.
  - Customers then get a **Track shipment** button on their order and in the dispatch email.
  - Without a link, they see the tracking number with a copy button.
- **Delivery zones.** Turn regions on or off; they're shown on the Shipping page and FAQ.

## 4. Payments — Settings → Payments

- The top card shows whether Razorpay is connected, and in which mode.
  - Keys are **server environment variables**; they're never entered in the browser.
  - Setup steps are in [DEPLOYMENT.md](DEPLOYMENT.md#6-razorpay).
- **Methods offered:** online payment, cash on delivery, the COD fee, and the COD maximum order value.
- **Refunds:**
  - Cancelling a paid online order refunds it automatically through Razorpay.
  - Refunds for COD orders are recorded as *manual*: send the money by bank transfer yourself and keep the reference.

## 5. Your team — Employees and Roles

**Roles (Admin → Roles)** bundle permissions. Four are seeded:

| Role | Area | Can |
|---|---|---|
| Store Manager | Admin dashboard | Everything except employees, roles and settings |
| Fulfilment | Employee workspace | Pack and dispatch orders (only unclaimed ones or their own), view stock, their tasks |
| Inventory | Employee workspace | View and adjust stock, view products, their tasks |
| Customer Support | Employee workspace | Support tickets, returns, their tasks |

- Edit these or create your own.
- Three permissions are **owner-only** and can't be given to any role: managing employees, managing roles and changing settings.
- Every permission is enforced by the server, not just hidden in menus.

**Adding someone (Admin → Employees → Invite employee):**
1. Enter their name, work email, job title and role. You never choose their password.
2. They get an email with a **set-password link (valid 72 hours)**. Use the send icon (*Resend invitation*) if it expires.
3. **Changing their role** takes effect on their next click.
4. **Remove access** (or setting them inactive) ends all their sessions immediately and keeps their history.

See [EMPLOYEE_ONBOARDING.md](EMPLOYEE_ONBOARDING.md) for what to send new staff.

## 6. Catalogue — Products, Categories, Inventory

- **Products → New product:**
  - name, category, short description (shown on cards and in Google), description, highlights and specifications;
  - **variants**, each with its own SKU, price, optional "was" price, and opening stock;
  - **Status:** *Draft* hides a product, *Active* shows it, *Archived* retires it (old orders keep working).
- **Images.** Upload JPEG, PNG or WebP of at least 200×200 px.
  - They're resized to 1600 px and 600 px WebP automatically, and camera location data is removed.
  - Use square or 4:3 photos on a plain background, about 1600 px wide.
- **Search & sharing** (optional): a custom Google title and description per product.
- **Stock** is changed only in **Inventory → Adjust** (restock, adjustment, damage, return), always with a reason.
  - Every change is in the stock ledger and audit log.
  - Orders reserve stock at checkout, and stock can never go below zero.

## 7. Orders, returns and support

- **Orders.** Search and filter; open an order to see payment, timeline, internal notes and the invoice.
  - Staff move orders: processing → packed → shipped (courier + tracking required) → delivered. The customer is emailed at each step.
  - You can cancel until dispatch. Stock is restored and online payments are refunded.
- **Invoice.** On an order, *Invoice* opens a printable GST invoice; use *Print or save as PDF*. Customers can open theirs from their account.
- **Returns.**
  - Customers request returns for delivered orders within the return window (*Settings → Returns*).
  - Support or managers then: approve → mark received (with or without restocking) → refund.
  - The refund is the item price minus its share of any discount, plus its tax if prices were tax-exclusive. Shipping is not refunded.
- **Support tickets** come from the Contact page; replies are emailed to the customer.

## 8. Marketing

- **Coupons.** Percentage off, fixed amount off, or free shipping, each with:
  - a minimum order;
  - start and end dates;
  - a total usage limit and a per-customer limit.
- **Share links.** The ↗ button copies a link like `https://brightnest.in/?coupon=WELCOME10`. Anyone who opens it gets the code applied automatically in their cart. Use these in WhatsApp, Instagram and email campaigns.
- **Homepage (Content).** Announcement bar, hero, promotional banners and featured products. The hero has three images on the website: main, left and right. Each is a JPEG, PNG or WebP up to 2 MB, and the main image covers part of the other two, so keep subjects centred. Upload, replace or remove any of them, then choose **Publish hero** to make the changes live; an empty slot shows an illustration. **Shop by room** holds up to 8 cards, each with a title, description, link and optional image (same file limits). Unlike the hero, changes there go live as soon as you save them. Use the arrows to reorder and the switch to hide a room. Until the first room is added the section lists product categories; if every room is hidden the section disappears.
- **Reviews.** Only customers with a delivered order can review, once per product. Approve reviews before they appear.

## 9. Reports

**Admin → Reports**, for any date range:
- **Sales:** revenue, orders, units, discounts, shipping, refunds, by category and payment method.
- **Products:** units, orders, revenue, returns and return rate, current stock, and active variants with no sales.
- **Coupons & campaigns:** orders, customers, discount given, revenue, and average order per code.

**CSV exports:**
- Orders, products, coupons and inventory. Every report has a download button.
- **Customers** (owner, or staff with *manage customers*). Each customer export is written to the audit log because it contains personal data.

## 10. Analytics (optional)

- Set `VITE_PLAUSIBLE_DOMAIN` (Plausible, privacy-friendly) or `VITE_GA_MEASUREMENT_ID` (Google Analytics 4) on the storefront and redeploy.
- Visitors see a consent banner, and nothing loads unless they choose **Allow analytics**. Browsers sending Do Not Track or Global Privacy Control are treated as "no".
- Only page views (not account, checkout or admin pages) and product, cart and purchase events are sent, never names, emails, phone numbers or addresses.

## 11. Audit log

**Admin → Audit log** records every staff action with who, what, when, details and IP. It can't be edited or deleted. Check it after any surprise.

## 12. Before launch

- Replace the template **Privacy, Terms, Shipping and Returns** text with your own, reviewed by a lawyer. Some numbers on those pages (rates, return window) already follow Settings automatically.
- Delete or adjust the sample coupons (`WELCOME10`, `FREESHIP`, `BULK15`, `DIWALI250`).
- Walk through [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md).


## Payment methods and sign-in options

**Finish setting up your store.** The Overview page lists anything still missing:
- **Online payments off.** Set the Razorpay keys on the server. Use **test** keys first; they're free from the Razorpay dashboard in Test Mode.
- **"Sign in with Google" hidden.** Paste your Google Web client ID in **Settings → Sign-in**.

**What customers can pick at checkout.** Online payments are enabled once the keys are set and **Settings → Payments → Online payments** is on. Customers can then choose:
- **UPI** (Google Pay, PhonePe, Paytm, BHIM…)
- **Credit or debit card**
- **Net banking**
- **Wallets**
- **Cash on delivery**

All the online options open Razorpay's secure window on the chosen tab. You can untick any online method in Settings → Payments.

**Order status.** An order is marked paid only after the server verifies Razorpay's signature.
