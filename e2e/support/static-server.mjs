/**
 * Serves the mobile app's web export (mobile/dist-web) for browser tests, with SPA fallback.
 * Only /api/__e2e/* (the Razorpay simulator's test hook) is proxied to the e2e API; the app itself
 * calls the API cross-origin with a bearer token, exactly as the phone apps do.
 *   node static-server.mjs <dir> <port> <apiOrigin>
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const [, , dir, port, api] = process.argv;
const root = path.resolve(dir);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/__e2e/')) {
      const body = await new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
      const up = await fetch(api + url.pathname + url.search, { method: req.method, headers: { 'content-type': req.headers['content-type'] || 'application/json' }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
      res.writeHead(up.status, { 'content-type': up.headers.get('content-type') || 'application/json' });
      return res.end(Buffer.from(await up.arrayBuffer()));
    }
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(Number(port), () => console.log(`mobile web on http://localhost:${port}`));
