#!/usr/bin/env node
/**
 * Production smoke test — run after every deploy. Needs only Node 20+, no installs.
 *
 *   node scripts/smoke-test.mjs --store https://brightnest.in --api https://api.brightnest.in
 *   # optional sign-in checks with a dedicated test customer (create it once on the live site):
 *   SMOKE_EMAIL=smoke@yourdomain.in SMOKE_PASSWORD=... node scripts/smoke-test.mjs --store ... --api ...
 *
 * Read-only apart from signing the test customer in and out and adding/removing one cart item.
 * Exit code 1 if any check fails. --allow-http skips the HTTPS checks (for local rehearsals only).
 */
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]] : acc), []));
const STORE = String(args.store || '').replace(/\/$/, '');
const API = String(args.api || STORE).replace(/\/$/, '');
const ALLOW_HTTP = Boolean(args['allow-http']);
if (!/^https?:\/\//.test(STORE)) {
  console.error('Usage: node scripts/smoke-test.mjs --store https://your-store --api https://your-api [--allow-http]');
  process.exit(2);
}

const results = [];
const check = async (name, fn) => {
  try {
    const detail = await fn();
    results.push({ ok: true, name, detail });
    console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ ok: false, name, detail: err.message });
    console.log(`✗ ${name} — ${err.message}`);
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const get = (url, opts = {}) => fetch(url, { redirect: 'manual', ...opts, headers: { 'user-agent': 'BrightnestSmokeTest/1.0', ...(opts.headers || {}) } });
const json = async (res) => {
  const t = await res.text();
  try {
    return JSON.parse(t);
  } catch {
    throw new Error(`expected JSON, got ${res.status} ${res.headers.get('content-type')}: ${t.slice(0, 80)}`);
  }
};

let product;

await check('Storefront loads', async () => {
  const r = await get(`${STORE}/`);
  expect(r.status === 200, `status ${r.status}`);
  const html = await r.text();
  expect(html.includes('id="root"'), 'app shell missing');
  return `${Math.round(html.length / 1024)} KB HTML`;
});

await check('Security headers on the storefront', async () => {
  const r = await get(`${STORE}/`);
  const h = (k) => r.headers.get(k) || '';
  const missing = ['content-security-policy', 'x-content-type-options', 'referrer-policy'].filter((k) => !h(k));
  if (!ALLOW_HTTP) !h('strict-transport-security') && missing.push('strict-transport-security');
  expect(!missing.length, `missing ${missing.join(', ')}`);
  expect(/frame-ancestors 'none'/.test(h('content-security-policy')) || h('x-frame-options') === 'DENY', 'page can be framed (clickjacking)');
  return 'CSP, HSTS, nosniff, frame protection';
});

if (!ALLOW_HTTP) {
  await check('HTTP redirects to HTTPS', async () => {
    const r = await get(args.http ? String(args.http) : STORE.replace('https://', 'http://')); // --http overrides for local rehearsals
    expect([301, 302, 307, 308].includes(r.status) && (r.headers.get('location') || '').startsWith('https://'), `status ${r.status} location ${r.headers.get('location')}`);
  });
}

await check('API reachable through the storefront (same-origin proxy)', async () => {
  const r = await get(`${STORE}/api/v1/settings/public`);
  expect(r.status === 200, `status ${r.status}`);
  const body = await json(r);
  expect(r.headers.get('cache-control')?.includes('no-store'), 'API responses should be no-store');
  return `store "${body.data.storeName}", online payments ${body.data.payment.onlineEnabled ? 'on' : 'off'}, COD ${body.data.payment.codEnabled ? 'on' : 'off'}`;
});

await check('API health (readiness)', async () => {
  const r = await get(`${API}/health/ready`);
  const body = await json(r);
  expect(r.status === 200 && body.status === 'ready', `status ${r.status} ${JSON.stringify(body)}`);
  return `version ${body.version}, up ${body.uptimeSeconds}s`;
});

await check('Products listed', async () => {
  const body = await json(await get(`${STORE}/api/v1/products?limit=3`));
  expect(body.data.length > 0, 'no active products');
  product = body.data[0];
  return `${body.meta.total} active products`;
});

await check('Product page deep link (SPA fallback)', async () => {
  const r = await get(`${STORE}/products/${product.slug}`);
  expect(r.status === 200 && (await r.text()).includes('id="root"'), `status ${r.status}`);
});

await check('Link previews for social apps (Open Graph)', async () => {
  const r = await get(`${STORE}/products/${product.slug}`, { headers: { 'user-agent': 'WhatsApp/2.24.1.0 A' } });
  const html = await r.text();
  expect(html.includes('og:title') && html.includes(product.name.replace(/&/g, '&amp;').slice(0, 20)), 'bot did not receive product Open Graph tags');
  expect(html.includes('og:image'), 'no og:image');
});

await check('robots.txt and sitemap.xml', async () => {
  const robots = await (await get(`${STORE}/robots.txt`)).text();
  // Vercel Preview deployments block all crawling on purpose; only Production is indexed.
  const preview = /preview deployment/i.test(robots);
  if (preview) expect(/^Disallow: \/$/m.test(robots), 'preview robots.txt should disallow everything');
  else {
    expect(robots.includes(`Sitemap: ${STORE}/sitemap.xml`), `robots.txt sitemap line should be ${STORE}/sitemap.xml`);
    expect(robots.includes('Disallow: /admin'), 'robots.txt should disallow /admin');
  }
  const sm = await get(`${STORE}/sitemap.xml`);
  const xml = await sm.text();
  expect(sm.status === 200 && xml.includes(`${STORE}/products/${product.slug}`), 'sitemap missing product URLs or wrong domain');
  return `${(xml.match(/<url>/g) || []).length} URLs${preview ? ' (Preview: crawling blocked)' : ''}`;
});

await check('Hashed assets are cached long-term', async () => {
  const html = await (await get(`${STORE}/`)).text();
  const asset = html.match(/\/assets\/[^"']+\.js/)?.[0];
  expect(asset, 'no /assets/*.js in index.html');
  const r = await get(`${STORE}${asset}`);
  expect(r.status === 200 && /immutable|max-age=31536000/.test(r.headers.get('cache-control') || ''), `cache-control: ${r.headers.get('cache-control')}`);
});

const photo = product?.images?.find((i) => i.url)?.url;
if (photo) {
  await check('Product photos are served', async () => {
    const r = await get(photo.startsWith('http') ? photo : `${STORE}${photo}`);
    expect(r.status === 200 && /^image\//.test(r.headers.get('content-type') || ''), `status ${r.status} ${r.headers.get('content-type')}`);
    return r.headers.get('content-type');
  });
}

await check('Cross-site requests are refused (CSRF origin check)', async () => {
  const r = await get(`${STORE}/api/v1/auth/login`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'x@example.com', password: 'x' }) });
  expect(r.status === 403, `expected 403, got ${r.status}`);
});

await check('Protected APIs require sign-in', async () => {
  for (const p of ['/api/v1/orders', '/api/v1/users/customers', '/api/v1/settings']) {
    const r = await get(`${STORE}${p}`);
    expect(r.status === 401, `${p} returned ${r.status}`);
  }
});

await check('Errors are generic (no stack traces)', async () => {
  const r = await get(`${STORE}/api/v1/does-not-exist`);
  const t = await r.text();
  expect(r.status === 404 && !/at .*\.js:\d+|node_modules/.test(t), `status ${r.status}`);
});

const EMAIL = process.env.SMOKE_EMAIL;
const PASSWORD = process.env.SMOKE_PASSWORD;
if (EMAIL && PASSWORD) {
  let cookie = '';
  const H = () => ({ origin: STORE, 'content-type': 'application/json', ...(cookie && { cookie }) });
  await check('Test customer can sign in; session cookie is HttpOnly, Secure, SameSite', async () => {
    const r = await get(`${STORE}/api/v1/auth/login`, { method: 'POST', headers: H(), body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
    expect(r.status === 200, `login status ${r.status}`);
    const sc = r.headers.get('set-cookie') || '';
    expect(/HttpOnly/i.test(sc), 'cookie not HttpOnly');
    expect(/SameSite=(Lax|Strict|None)/i.test(sc), 'cookie has no SameSite');
    if (!ALLOW_HTTP) expect(/;\s*Secure/i.test(sc), 'cookie not Secure');
    cookie = sc.split(';')[0];
  });
  await check('Session works and cart round-trips', async () => {
    const me = await json(await get(`${STORE}/api/v1/auth/me`, { headers: H() }));
    expect(me.data.user?.email === EMAIL.toLowerCase(), 'not signed in after login');
    const v = product.variants.find((x) => x.stock > 0);
    expect(v, 'first product has no stock to test with');
    const add = await get(`${STORE}/api/v1/cart/items`, { method: 'POST', headers: H(), body: JSON.stringify({ productId: product.id, variantId: v.id, quantity: 1 }) });
    expect(add.status === 200, `add to cart ${add.status}`);
    const del = await get(`${STORE}/api/v1/cart/items/${v.id}`, { method: 'DELETE', headers: H() });
    expect(del.status === 200, `remove from cart ${del.status}`);
  });
  await check('Sign out revokes the session on the server', async () => {
    const out = await get(`${STORE}/api/v1/auth/logout`, { method: 'POST', headers: H() });
    expect(out.status === 204, `logout status ${out.status}`);
    const r = await get(`${STORE}/api/v1/users/me`, { headers: { cookie } }); // replay the old cookie
    expect(r.status === 401, `old session still accepted (${r.status})`);
  });
} else {
  console.log('· Sign-in checks skipped (set SMOKE_EMAIL and SMOKE_PASSWORD for a test customer)');
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
console.log('Still do by hand: a real test payment + refund, a password reset email, and the launch checklist in docs/LAUNCH_CHECKLIST.md.');
process.exit(failed.length ? 1 : 0);
