/**
 * Search-engine and link-preview support for the single-page storefront.
 *
 *  GET /sitemap.xml            all public pages and active products
 *  GET /robots.txt             crawl rules + sitemap location
 *  GET /seo/products/:slug     pre-rendered HTML with Open Graph / Twitter / JSON-LD tags
 *  GET /seo/*                  the same for other storefront pages
 *
 * The storefront host forwards /sitemap.xml and /robots.txt here, and forwards link-preview bots
 * (WhatsApp, Facebook, X, LinkedIn, Slack…) to /seo/*, because those bots don't run JavaScript.
 * Google renders JavaScript, so the SPA also sets the same tags client-side.
 */
import { Router } from 'express';
import { limiter } from '../../middleware/security.js';
import { Category, Product } from '../../models/index.js';
import { env } from '../../config/env.js';
import { getSettings } from '../../services/pricing.js';
import { stockMap } from '../../services/catalog.js';

export const seo = Router();
// Only the SEO routes are limited here (this router is mounted at the app root, so a bare use() would hit every request).
const seoLimiter = limiter({ name: 'seo', windowMs: 60 * 1000, limit: 120 });
seo.use(['/sitemap.xml', '/robots.txt', '/seo'], seoLimiter);

const store = () => env.STORE_ORIGIN;
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** JSON for a <script> block: escape "<" so a product name can never close the tag. */
const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
const absolute = (url) => (!url ? `${store()}/og-default.png` : /^https?:\/\//.test(url) ? url : `${store()}${url}`);
const PRIVATE = ['/admin', '/staff', '/account', '/checkout', '/cart', '/wishlist', '/order-confirmation', '/login', '/register', '/forgot-password', '/reset-password'];

export const STATIC_PAGES = [
  { path: '/', title: 'Reusable home cleaning essentials', description: 'Reusable microfibre cloths and low-waste cleaning essentials for Indian homes. Free shipping over ₹999.' },
  { path: '/shop', title: 'Shop all products', description: 'Microfibre cloth bundles, kitchen and glass cloths, refills and gift sets.' },
  { path: '/about', title: 'About us', description: 'Why we make reusable cleaning essentials, and how they are made.' },
  { path: '/contact', title: 'Contact us', description: 'Questions about an order, a product or a bulk enquiry? We reply within one working day.' },
  { path: '/faq', title: 'FAQ', description: 'Care instructions, shipping, payments and returns — answered.' },
  { path: '/shipping', title: 'Shipping policy', description: 'Delivery times, charges and courier partners.' },
  { path: '/returns', title: 'Returns and refunds', description: 'How returns, refunds and cancellations work.' },
  { path: '/privacy', title: 'Privacy policy', description: 'What we collect, why, and the choices you have.' },
  { path: '/terms', title: 'Terms of service', description: 'Terms for using our store and buying from us.' },
];

function page({ title, description, path, image, type = 'website', extraMeta = '', ld, body }) {
  const name = esc(storeName);
  const url = `${store()}${path}`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${name}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="${name}"><meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(absolute(image))}">
<meta property="og:locale" content="en_IN">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(absolute(image))}">
${extraMeta}${ld ? `<script type="application/ld+json">${jsonLd(ld)}</script>` : ''}
</head><body>${body || `<h1>${esc(title)}</h1><p>${esc(description)}</p>`}<p><a href="${esc(url)}">Open ${esc(title)}</a></p></body></html>`;
}

let storeName = 'Brightnest';
async function refreshName() {
  storeName = (await getSettings()).business?.storeName || storeName;
}

const sendHtml = (res, html, status = 200) => res.status(status).type('html').set('Cache-Control', 'public, max-age=600, s-maxage=600').send(html);

seo.get('/robots.txt', (_req, res) => {
  // Preview/staging deployments must never be indexed.
  const lines = env.allowIndexing
    ? ['User-agent: *', 'Allow: /', ...PRIVATE.map((p) => `Disallow: ${p}`), '', `Sitemap: ${store()}/sitemap.xml`, '']
    : ['# Preview deployment — not for search engines', 'User-agent: *', 'Disallow: /', ''];
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600, s-maxage=3600').send(lines.join('\n'));
});

seo.get('/sitemap.xml', async (_req, res, next) => {
  try {
    const [products, categories] = await Promise.all([
      Product.find({ status: 'active', deletedAt: null }, 'slug updatedAt images name').sort({ updatedAt: -1 }).limit(45000).lean(),
      Category.find({ active: true }, 'slug updatedAt').lean(),
    ]);
    const url = (loc, lastmod, extra = '') => `<url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}${extra}</url>`;
    const body = [
      ...STATIC_PAGES.map((p) => url(`${store()}${p.path}`)),
      ...categories.map((c) => url(`${store()}/shop?category=${encodeURIComponent(c.slug)}`, c.updatedAt)),
      ...products.map((p) => {
        const img = p.images?.find((i) => i.url)?.url;
        return url(`${store()}/products/${p.slug}`, p.updatedAt, img ? `<image:image><image:loc>${esc(absolute(img))}</image:loc></image:image>` : '');
      }),
    ];
    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=3600, s-maxage=3600')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${body.join('\n')}\n</urlset>\n`);
  } catch (err) {
    next(err);
  }
});

async function productPreview(req, res, next) {
  try {
    await refreshName();
    const slug = String(req.params.slug);
    const p = /^[a-z0-9-]{1,120}$/.test(slug) ? await Product.findOne({ slug, status: 'active', deletedAt: null }).lean() : null;
    if (!p) return sendHtml(res, page({ title: 'Product not found', description: 'This product is no longer available.', path: `/products/${slug}` }).replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex">'), 404);
    const stocks = await stockMap([p._id]);
    const inStock = p.variants.some((v) => v.active !== false && (stocks.get(String(v._id))?.onHand ?? 0) > 0);
    const image = p.images?.find((i) => i.url)?.url;
    const title = p.seoTitle || p.name;
    const description = p.seoDescription || p.shortDescription;
    const prices = p.variants.filter((v) => v.active !== false).map((v) => v.price);
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.name,
      description: p.shortDescription,
      sku: p.sku,
      image: (p.images || []).filter((i) => i.url).map((i) => absolute(i.url)),
      brand: { '@type': 'Brand', name: storeName },
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'INR',
        lowPrice: Math.min(...prices),
        highPrice: Math.max(...prices),
        offerCount: prices.length,
        availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: `${store()}/products/${p.slug}`,
      },
      ...(p.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.reviewCount } } : {}),
    };
    const extraMeta = `<meta property="product:price:amount" content="${p.price}"><meta property="product:price:currency" content="INR"><meta property="product:availability" content="${inStock ? 'in stock' : 'out of stock'}">\n`;
    const body = `<h1>${esc(p.name)}</h1><p>${esc(p.shortDescription)}</p><p>From ₹${p.price}${inStock ? '' : ' — out of stock'}</p>`;
    return sendHtml(res, page({ title, description, path: `/products/${p.slug}`, image, type: 'product', extraMeta, ld, body }));
  } catch (err) {
    return next(err);
  }
}
seo.get('/seo/products/:slug', productPreview);

async function pagePreview(path, res) {
  await refreshName();
  const known = STATIC_PAGES.find((p) => p.path === path);
  const html = page({ ...(known || STATIC_PAGES[0]), path: known ? path : '/' });
  sendHtml(res, PRIVATE.some((p) => path.startsWith(p)) ? html.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex">') : html);
}

seo.get(/^\/seo(\/.*)?$/, (req, res) => pagePreview((req.params[0] || '/').split('?')[0], res));

/**
 * Link-preview bots on the normal page URLs. On Vercel the storefront rewrites bot requests for these
 * paths to the API function *without* changing the URL, so the bot is recognised here. Keep this list in
 * sync with BOT_UA in client/hosting.config.mjs (a test checks they match).
 */
export const BOT_UA =
  '.*(facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|TelegramBot|Pinterestbot|redditbot|SkypeUriPreview|Embedly|Iframely|vkShare|Applebot).*';
const BOT = new RegExp(BOT_UA);
const botsOnly = (req, _res, next) => (BOT.test(req.get('user-agent') || '') ? next() : next('router'));
seo.get('/products/:slug', botsOnly, productPreview);
seo.get(['/', ...STATIC_PAGES.filter((p) => p.path !== '/').map((p) => p.path)], botsOnly, (req, res) => pagePreview(req.path, res));
