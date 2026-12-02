/**
 * Environment configuration, validated at startup. The process refuses to start with
 * unsafe production settings (weak JWT secret, insecure cookies, missing DB URI).
 *
 * On Vercel (VERCEL=1) the system variables VERCEL_ENV, VERCEL_URL, VERCEL_BRANCH_URL and
 * VERCEL_PROJECT_PRODUCTION_URL are used to allow the deployment's own origins (so Preview
 * deployments work without editing CLIENT_URL) and serverless-safe defaults are applied.
 */
import { z } from 'zod';

const onVercel = process.env.VERCEL === '1';
const httpsOrigin = (host) => (host ? `https://${String(host).replace(/^https?:\/\//, '').replace(/\/$/, '')}` : null);
const list = (v) => String(v || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

const bool = (def) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? def : v === 'true' || v === '1'));

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    // Exact storefront origins allowed by CORS and the CSRF origin check (comma-separated).
    // CLIENT_ORIGIN is accepted as an alias. On Vercel the deployment's own URLs are added automatically.
    CLIENT_URL: z.string().optional(),
    CLIENT_ORIGIN: z.string().optional(),
    // Public URL of the API. On Vercel the API shares the storefront's domain, so it defaults to that.
    API_PUBLIC_URL: z.string().optional(),
    // Public storefront URL used in sitemaps, canonical links and share previews. Defaults to the first CLIENT_URL.
    STORE_URL: z.string().optional(),
    // Vercel overwrites X-Forwarded-For with the real client IP, so one hop is trusted there by default.
    TRUST_PROXY: z.coerce.number().int().min(0).default(onVercel ? 1 : 0),

    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    // Lifetime of mobile-app bearer tokens (customers stay signed in on their phone; revocable server-side).
    MOBILE_SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    COOKIE_SECURE: bool(undefined),
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_DOMAIN: z.string().optional(),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

    RATE_LIMIT_ENABLED: bool(true),
    // memory = per process (fine for one long-running server); mongo = shared by every serverless instance.
    RATE_LIMIT_STORE: z.enum(['memory', 'mongo']).default(onVercel ? 'mongo' : 'memory'),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().default(10),

    // Google sign-in. GOOGLE_CLIENT_ID is the *Web* OAuth client id (also used by the Android app);
    // GOOGLE_EXTRA_CLIENT_IDS lists other accepted audiences (the iOS client id), comma-separated.
    // Client ids are public values, not secrets.
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_EXTRA_CLIENT_IDS: z.string().optional(),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    PAYMENT_RESERVATION_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(30),
    // In-process timers for background jobs (long-running servers only; never on Vercel).
    JOBS_ENABLED: bool(!onVercel),
    // Shared secret for /api/v1/internal/jobs/* (Vercel Cron sends it as "Authorization: Bearer <secret>").
    CRON_SECRET: z.string().optional(),
    // Sync MongoDB indexes when a process starts. Off on Vercel (cold starts); run `npm run db:indexes` instead.
    SYNC_INDEXES: bool(!onVercel),

    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_SECURE: bool(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_FROM: z.string().default('Brightnest <no-reply@brightnest.example>'),

    STORAGE_DRIVER: z.enum(['local', 'gridfs']).default(onVercel ? 'gridfs' : 'local'),
    UPLOAD_DIR: z.string().default('uploads'),
    MAX_UPLOAD_MB: z.coerce.number().min(0.1).max(10).default(2),

    // Optional chat webhook (Slack/Discord/Google Chat) for operational alerts.
    ALERT_WEBHOOK_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .transform((e) => {
    const configured = list(e.CLIENT_URL || e.CLIENT_ORIGIN);
    const vercelEnv = onVercel ? process.env.VERCEL_ENV || 'production' : null;
    const vercelOrigins = onVercel
      ? [httpsOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL), httpsOrigin(process.env.VERCEL_BRANCH_URL), httpsOrigin(process.env.VERCEL_URL)].filter(Boolean)
      : [];
    // The site's own public address, used in emails and links: configured domain first; otherwise the
    // production URL on Production deployments, or the branch/deployment URL on Previews.
    const deploymentOrigin =
      vercelEnv === 'production' ? httpsOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) : httpsOrigin(process.env.VERCEL_BRANCH_URL) || httpsOrigin(process.env.VERCEL_URL);
    const publicOrigin = configured[0] || deploymentOrigin || 'http://localhost:5173';
    return {
      ...e,
      COOKIE_SECURE: e.COOKIE_SECURE ?? e.NODE_ENV === 'production',
      CLIENT_ORIGINS: [...new Set([...(configured.length || onVercel ? configured : ['http://localhost:5173']), ...vercelOrigins])],
      PUBLIC_ORIGIN: publicOrigin,
      API_PUBLIC_URL: (e.API_PUBLIC_URL || (onVercel ? publicOrigin : 'http://localhost:4000')).replace(/\/$/, ''),
      STORE_ORIGIN: (e.STORE_URL || publicOrigin).trim().replace(/\/$/, ''),
      razorpayEnabled: Boolean(e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET),
      googleEnabled: Boolean(e.GOOGLE_CLIENT_ID),
      GOOGLE_AUDIENCES: [...new Set([e.GOOGLE_CLIENT_ID, ...list(e.GOOGLE_EXTRA_CLIENT_IDS)].filter(Boolean))],
      isProd: e.NODE_ENV === 'production',
      isTest: e.NODE_ENV === 'test',
      onVercel,
      // production | preview | development (Vercel) — or NODE_ENV elsewhere.
      deployEnv: vercelEnv || e.NODE_ENV,
      // Only the real production site should be indexed by search engines.
      allowIndexing: vercelEnv ? vercelEnv === 'production' : true,
    };
  })
  .superRefine((e, ctx) => {
    if (Boolean(e.RAZORPAY_KEY_ID) !== Boolean(e.RAZORPAY_KEY_SECRET)) {
      ctx.addIssue({ code: 'custom', message: 'Set both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or neither.' });
    }
    for (const id of e.GOOGLE_AUDIENCES) {
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) ctx.addIssue({ code: 'custom', message: `Google client id "${id}" should look like 1234-abc.apps.googleusercontent.com.` });
    }
    if (e.RAZORPAY_KEY_ID && !/^rzp_(test|live)_/.test(e.RAZORPAY_KEY_ID)) ctx.addIssue({ code: 'custom', message: 'RAZORPAY_KEY_ID should start with rzp_test_ or rzp_live_.' });
    if (e.onVercel && e.STORAGE_DRIVER === 'local') ctx.addIssue({ code: 'custom', message: 'STORAGE_DRIVER=local cannot work on Vercel (read-only, temporary disk). Use gridfs.' });
    // Vercel Functions reject request bodies over 4.5 MB before our code runs.
    if (e.onVercel && e.MAX_UPLOAD_MB > 4) ctx.addIssue({ code: 'custom', message: 'MAX_UPLOAD_MB must be 4 or less on Vercel (4.5 MB request body limit).' });
    if (e.onVercel && e.deployEnv !== 'development' && (!e.CRON_SECRET || e.CRON_SECRET.length < 16)) {
      ctx.addIssue({ code: 'custom', message: 'CRON_SECRET (16+ random characters) is required on Vercel so scheduled jobs can authenticate.' });
    }
    if (!e.isProd) return;
    if (e.RAZORPAY_KEY_ID?.startsWith('rzp_test_') && e.deployEnv === 'production') console.warn('[env] Razorpay is in TEST mode in production: no real money will be collected.');
    if (e.CLIENT_ORIGINS.some((o) => !o.startsWith('https://'))) ctx.addIssue({ code: 'custom', message: 'CLIENT_URL origins must use https:// in production.' });
    if (!e.CLIENT_ORIGINS.length) ctx.addIssue({ code: 'custom', message: 'Set CLIENT_URL to your storefront origin(s).' });
    if (!e.COOKIE_SECURE) ctx.addIssue({ code: 'custom', message: 'COOKIE_SECURE must be true in production (HTTPS only).' });
    if (e.COOKIE_SAMESITE === 'none' && !e.COOKIE_SECURE) ctx.addIssue({ code: 'custom', message: 'SameSite=None requires secure cookies.' });
    if (/change-me|example|secret/i.test(e.JWT_SECRET)) ctx.addIssue({ code: 'custom', message: 'JWT_SECRET looks like a placeholder.' });
    if (e.RAZORPAY_KEY_ID && !e.RAZORPAY_WEBHOOK_SECRET) ctx.addIssue({ code: 'custom', message: 'RAZORPAY_WEBHOOK_SECRET is required when Razorpay is enabled.' });
  });

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${msg}`);
  }
  return Object.freeze(parsed.data);
}

export const env = load();
