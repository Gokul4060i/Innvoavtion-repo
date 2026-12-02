#!/usr/bin/env node
/**
 * Two modes:
 *   npm run vercel:config            (repo root)  → ../vercel.json: storefront + API as ONE Vercel project
 *   npm run hosting -- https://api…  (client/)    → client/vercel.json + netlify.toml for a storefront-only
 *                                                  deployment that proxies to an API hosted elsewhere
 * Both files proxy /api, /uploads, /sitemap.xml and /robots.txt to the API (so the session cookie stays
 * first-party), send link-preview bots to the API's /seo pages, set security headers, cache hashed
 * assets for a year and fall back to index.html for client-side routes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOT_UA, PUBLIC_PAGES, SECURITY_HEADERS } from '../hosting.config.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// ---------- Vercel, frontend + API in ONE project (recommended) ----------
// npm run vercel:config (repo root) → writes ../vercel.json
if (process.argv.includes('--vercel')) {
  const FN = '/api/index';
  const hasBot = [{ type: 'header', key: 'user-agent', value: BOT_UA }];
  const config = {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null,
    // --include=dev: NODE_ENV=production is set for the runtime and would otherwise make npm skip vite.
    installCommand: 'npm ci --include=dev --prefix client && npm ci --omit=dev --prefix server',
    buildCommand: 'npm run build --prefix client',
    outputDirectory: 'client/dist',
    // Mumbai: put the API next to an Atlas cluster in ap-south-1 (Mumbai).
    regions: ['bom1'],
    // Also set NODEJS_HELPERS=0 as a Vercel environment variable (all environments): `build.env` is
    // legacy and the CLI ignores it. server/src/vercel.js removes the helpers anyway if they are added.
    build: { env: { NODEJS_HELPERS: '0' } },
    functions: {
      'api/index.js': {
        maxDuration: 60,
        // Native/optional modules that are loaded dynamically, so the file tracer can't always see them.
        includeFiles: 'server/node_modules/{@img,sharp,bcrypt,node-gyp-build}/**',
      },
    },
    cleanUrls: false,
    trailingSlash: false,
    // Each destination carries the original path in `__bn` so the function can always rebuild the
    // request URL (server/src/vercel.js), whichever URL Vercel hands it; the key is removed before routing.
    rewrites: [
      { source: '/api/:path*', destination: `${FN}?__bn=api/:path*` },
      { source: '/uploads/:path*', destination: `${FN}?__bn=uploads/:path*` },
      { source: '/health/:path*', destination: `${FN}?__bn=health/:path*` },
      { source: '/health', destination: `${FN}?__bn=health` },
      { source: '/sitemap.xml', destination: `${FN}?__bn=sitemap.xml` },
      { source: '/robots.txt', destination: `${FN}?__bn=robots.txt` },
      // Link-preview bots (WhatsApp, Facebook…) don't run JavaScript: the API renders their tags.
      { source: '/products/:slug', has: hasBot, destination: `${FN}?__bn=products/:slug` },
      { source: `/:page(${PUBLIC_PAGES.join('|')})`, has: hasBot, destination: `${FN}?__bn=:page` },
      { source: '/', has: hasBot, destination: `${FN}?__bn=` },
      // Everything else is the React app (client-side routes work after refresh).
      { source: '/((?!assets/).*)', destination: '/index.html' },
    ],
    headers: [
      { source: '/(.*)', headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })) },
      { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/index.html', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ],
    // Hobby allows two daily cron jobs; on Pro, change release-reservations to "*/5 * * * *".
    // Expired reservations are also released on demand during normal traffic, so daily is enough.
    crons: [
      { path: '/api/v1/internal/jobs/release-reservations', schedule: '0 21 * * *' },
      { path: '/api/v1/internal/jobs/reconcile-refunds', schedule: '30 21 * * *' },
    ],
  };
  fs.writeFileSync(path.join(root, '..', 'vercel.json'), `${JSON.stringify(config, null, 2)}\n`);
  console.log('✓ Wrote vercel.json at the repository root (frontend + API in one Vercel project)');
  process.exit(0);
}

// ---------- Frontend-only hosting with the API elsewhere (Render, Docker…) ----------
const api = (process.argv[2] || process.env.API_ORIGIN || '').replace(/\/$/, '');
if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(api)) {
  console.error('Usage: npm run hosting -- https://api.your-store.in   (the API origin, https, no path)');
  process.exit(1);
}

// ---------- Vercel ----------
const hasBot = [{ type: 'header', key: 'user-agent', value: BOT_UA }];
const vercel = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  framework: 'vite',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  cleanUrls: false,
  trailingSlash: false,
  rewrites: [
    { source: '/api/:path*', destination: `${api}/api/:path*` },
    { source: '/uploads/:path*', destination: `${api}/uploads/:path*` },
    { source: '/sitemap.xml', destination: `${api}/sitemap.xml` },
    { source: '/robots.txt', destination: `${api}/robots.txt` },
    { source: '/products/:slug', has: hasBot, destination: `${api}/seo/products/:slug` },
    { source: `/:page(${PUBLIC_PAGES.join('|')})`, has: hasBot, destination: `${api}/seo/:page` },
    { source: '/', has: hasBot, destination: `${api}/seo/` },
    { source: '/((?!assets/).*)', destination: '/index.html' },
  ],
  headers: [
    { source: '/(.*)', headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })) },
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    { source: '/index.html', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
  ],
};
fs.writeFileSync(path.join(root, 'vercel.json'), `${JSON.stringify(vercel, null, 2)}\n`);

// ---------- Netlify ----------
const q = (s) => JSON.stringify(s);
const netlify = `# Generated by \`npm run hosting -- ${api}\` — edit hosting.config.mjs instead.
[build]
  command = "npm run build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "22"

# Link-preview bots get pre-rendered tags from the API (they don't run JavaScript).
${['/', '/products/*', ...PUBLIC_PAGES.map((p) => `/${p}`)].map((p) => `[[edge_functions]]\n  function = "bot-previews"\n  path = "${p}"\n`).join('\n')}
[[redirects]]
  from = "/api/*"
  to = "${api}/api/:splat"
  status = 200
  force = true

[[redirects]]
  from = "/uploads/*"
  to = "${api}/uploads/:splat"
  status = 200
  force = true

[[redirects]]
  from = "/sitemap.xml"
  to = "${api}/sitemap.xml"
  status = 200
  force = true

[[redirects]]
  from = "/robots.txt"
  to = "${api}/robots.txt"
  status = 200
  force = true

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[[headers]]
  for = "/*"
  [headers.values]
${Object.entries(SECURITY_HEADERS).map(([k, v]) => `    ${q(k)} = ${q(v)}`).join('\n')}

[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"

[[headers]]
  for = "/index.html"
  [headers.values]
    Cache-Control = "no-cache"
`;
fs.writeFileSync(path.join(root, 'netlify.toml'), netlify);

fs.mkdirSync(path.join(root, 'netlify/edge-functions'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'netlify/edge-functions/bot-previews.js'),
  `// Generated by scripts/hosting.mjs. Sends link-preview bots to the API's pre-rendered /seo pages.
const API = ${q(api)};
const BOT = new RegExp(${q(BOT_UA)});
const PAGES = new Set(${q(['', ...PUBLIC_PAGES])});

export default async (request, context) => {
  const url = new URL(request.url);
  if (!BOT.test(request.headers.get('user-agent') || '')) return context.next();
  const product = url.pathname.match(/^\\/products\\/([a-z0-9-]{1,120})$/);
  const page = url.pathname.replace(/^\\//, '');
  if (!product && !PAGES.has(page)) return context.next();
  return fetch(\`\${API}/seo/\${product ? \`products/\${product[1]}\` : page}\`, { headers: { 'user-agent': request.headers.get('user-agent') || '' } });
};
`,
);
console.log(`✓ Wrote vercel.json, netlify.toml and netlify/edge-functions/bot-previews.js for ${api}`);
