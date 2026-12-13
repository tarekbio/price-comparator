/* The demo shops: four small static sites on ports 4101-4104, one per adapter.
 * They exist so the crawler, the matcher and the evals have real HTML to read
 * without touching any real shop.  node demo-shops/server.mjs */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import { loadAdapters, ROOT } from '../engine/adapters.mjs';

const SITES = join(ROOT, 'demo-shops', 'sites');
const TYPES = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

function stubProduct(shop, path) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${shop.name}</title></head>
<body style="font-family:sans-serif;margin:2rem"><h1>${shop.name}</h1>
<p>This is a demo shop. Product pages are not part of the demo; the price comes from the listing page.</p>
<p><code>${path.replace(/[<>&]/g, '')}</code></p><p><a href="${shop.start[0]}">Back to the list</a></p></body></html>`;
}

export function startShops({ host = '127.0.0.1', adapters = loadAdapters() } = {}) {
  const servers = adapters.map((shop) => {
    const root = join(SITES, shop.slug);
    const server = createServer(async (req, res) => {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(root, path));
      if (!file.startsWith(root)) {
        res.writeHead(400).end();
        return;
      }
      try {
        const body = await readFile(file);
        const ext = file.slice(file.lastIndexOf('.'));
        res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream' }).end(body);
      } catch {
        if (/^\/(product|item|i)\//.test(path)) {
          res.writeHead(200, { 'content-type': TYPES['.html'] }).end(stubProduct(shop, path));
        } else {
          res.writeHead(404, { 'content-type': TYPES['.txt'] }).end('not found');
        }
      }
    });
    server.listen(shop.port, host);
    return server;
  });
  return {
    urls: adapters.map((a) => `${a.name}: http://${host === '0.0.0.0' ? 'localhost' : host}:${a.port}${a.start[0]}`),
    ready: Promise.all(servers.map((s) => new Promise((r, j) => { if (s.listening) r(); else { s.once('listening', r); s.once('error', j); } }))),
    close: () => Promise.all(servers.map((s) => new Promise((r) => s.close(r)))),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const shops = startShops({ host: process.env.SHOP_BIND || '127.0.0.1' });
  await shops.ready;
  console.log('Demo shops are running:');
  for (const u of shops.urls) console.log(`  ${u}`);
}
