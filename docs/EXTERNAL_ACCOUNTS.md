# Accounts and credentials you must set up yourself

None of these can be created for you, and none of them are in the code. Each value goes into the host's environment-variable settings, never into git.

| # | Service | Required? | What you create | Where the values go | Rough cost |
|---|---|---|---|---|---|
| 1 | **Git hosting** (GitHub/GitLab) | Yes | A private repository for this code | Connected to Vercel and Render | Free |
| 2 | **MongoDB Atlas** | Yes | Project, **Flex or M10 cluster** (Mumbai), app user (readWrite), backup user (read), network access rule | API: `MONGODB_URI` | Flex has a low monthly cap; M10 costs more. Free tier is too small for a live store. |
| 3 | **API hosting**: Vercel (Option A) **or** Render/Railway/Fly/Docker (Option B). See [VERCEL.md §2](VERCEL.md#2-architecture-decision-yours-to-make) | Yes | Option A: the same Vercel project + the **Static IPs** add-on (so Atlas can allowlist fixed IPs). Option B: web service from `render.yaml` (Starter or higher, not free/sleeping) | Option A: [server/vercel.env.example](../server/vercel.env.example). Option B: [DEPLOYMENT.md](DEPLOYMENT.md#production-environment-variables-api) | A: about $100/month for Static IPs. B: Render Starter |
| 4 | **Storefront hosting** (Vercel; Netlify as alternative) | Yes | **Vercel Pro** team (Hobby is non-commercial only). Option A: project at the repo root. Option B: root `client/` | `VITE_*` variables (public, no secrets); in Option A also every API variable | Pro: per-member monthly fee |
| 5 | **Domain name** (any registrar) | Yes | e.g. `brightnest.in`; DNS records for the storefront (+ `api.` if used) | Vercel/Render domain settings; then `CLIENT_URL`, `STORE_URL`, `API_PUBLIC_URL` | Yearly fee |
| 6 | **Razorpay** | For online payments | Account + **KYC/activation**; test keys first, then live keys; one webhook per mode with its own secret | API: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Per-transaction fee |
| 7 | **Transactional email** (Brevo, Amazon SES, Postmark, Zoho ZeptoMail…) | Yes (password resets, staff invites, order emails) | Account, verified sending domain (**SPF, DKIM, DMARC** DNS records), SMTP credentials | API: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Free tiers usually cover a small store |
| 8 | **Uptime monitoring** (UptimeRobot, Better Stack) | Strongly recommended | Monitors for the storefront URL and `https://<api>/health/ready` | Their dashboard | Free tier |
| 9 | **Chat alerts** (Slack/Discord/Google Chat incoming webhook) | Recommended | An incoming-webhook URL for a private channel | API: `ALERT_WEBHOOK_URL` | Free |
| 10 | **Analytics** (Plausible or Google Analytics 4) | Optional | Site/property for your domain | Storefront: `VITE_PLAUSIBLE_DOMAIN` or `VITE_GA_MEASUREMENT_ID` | Plausible paid; GA free |
| 11 | **Google Search Console / Bing Webmaster** | Recommended | Verify the domain, submit `/sitemap.xml` | Their dashboard | Free |
| 12 | **Backup storage** (S3/R2/Drive or an encrypted disk) | Recommended | Somewhere outside Atlas for `backup.sh` output | Wherever you keep it | Small |
| 13 | **Courier accounts** (Delhivery, Shiprocket, …) | When you ship | Pickup account; their public tracking-link format | Admin → Settings → Shipping → Couriers | Per shipment |
| 17 | **Google Cloud project** (Sign in with Google) | Optional | OAuth consent screen (published), Web client (JavaScript origins = your domains), Android client (package + SHA-1s), iOS client (bundle id); one project for staging, one for production | API: `GOOGLE_CLIENT_ID`, `GOOGLE_EXTRA_CLIENT_IDS`; app: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (all public ids). See [GOOGLE_SIGN_IN.md](GOOGLE_SIGN_IN.md) | Free |
| 14 | **Expo account** (EAS Build / Submit) | For the mobile apps | Project linked with `eas init`; environment variables per profile | expo.dev → Project → Environment variables: `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_WEBSITE_URL` (public values only) | Free tier for occasional builds; paid plans for priority/more builds |
| 15 | **Apple Developer Program** | iOS app | Enrol (individual or organisation; organisations need a D-U-N-S number); App Store Connect app record for `in.brightnest.shop` | EAS manages certificates; `eas submit` uploads builds | $99 / year |
| 16 | **Google Play Console** | Android app | Developer account; app record for `in.brightnest.shop`; closed testing track (required for new personal accounts before production) | `eas submit` or manual AAB upload | $25 one-time |

## Secrets you generate yourself

| Secret | How | Where |
|---|---|---|
| `CRON_SECRET` (Vercel only) | Same command; 16+ characters | Vercel env (Production and Preview); Vercel Cron sends it automatically |
| `JWT_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` (Render can generate it) | API only; different for staging and production |
| `RAZORPAY_WEBHOOK_SECRET` | Any long random string (same command) | Razorpay webhook settings **and** API |
| First admin password (`SEED_ADMIN_PASSWORD`) | A long passphrase; change it after first sign-in | Only when running `npm run seed` |
| Atlas user passwords | Atlas "Autogenerate" | Inside `MONGODB_URI` |

## Business and legal (not technical, but required to sell)

- GST registration and GSTIN, and HSN codes for your products (needed for valid tax invoices).
- A lawyer-reviewed **Privacy Policy**, **Terms**, **Shipping** and **Returns/Refunds** policy. The site ships with templates.
  - Indian consumer-protection e-commerce rules require clear return/refund, grievance-officer and seller details.
  - The DPDP Act 2023 applies to customer personal data.
- A support email and phone that someone monitors. They're shown on the site and in emails.
