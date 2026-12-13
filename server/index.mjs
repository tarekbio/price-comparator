/* The API and the built front-end, on one port. No framework: node:http and node:sqlite.
 *
 *   GET /api/phones           every phone with its lowest in-stock price
 *   GET /api/phones/:slug     one phone, its offers cheapest first, and what else was seen
 *   GET /api/run              the latest crawl: verdict, counts, and everything not written
 *   GET /api/health           { ok: true }
 *   anything else             web/dist (the React app), with index.html as the fallback
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { ROOT } from '../engine/adapters.mjs';
import { openDb } from '../engine/db.mjs';

const DIST = join(ROOT, 'web', 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.ico': 'image/x-icon',
};

export function api(db) {
  const phones = db.prepare(`
    SELECT p.slug, p.brand, p.model, p.network, p.ram, p.storage,
      (SELECT MIN(o.price) FROM offers o WHERE o.phone_slug = p.slug AND o.price IS NOT NULL AND o.stock = 'in_stock' AND o.storage = p.storage) AS lowest,
      (SELECT MAX(o.price) FROM offers o WHERE o.phone_slug = p.slug AND o.price IS NOT NULL AND o.stock = 'in_stock' AND o.storage = p.storage) AS highest,
      (SELECT COUNT(DISTINCT o.shop) FROM offers o WHERE o.phone_slug = p.slug) AS shops
    FROM phones p ORDER BY p.brand, p.model`);
  const lowestShop = db.prepare(`
    SELECT s.name FROM offers o JOIN shops s ON s.slug = o.shop
    WHERE o.phone_slug = ? AND o.storage = ? AND o.price = ? AND o.stock = 'in_stock' LIMIT 1`);
  const phone = db.prepare('SELECT * FROM phones WHERE slug = ?');
  const offers = db.prepare(`
    SELECT o.shop, s.name AS shop_name, o.ram, o.storage, o.colour, o.title, o.price, o.old_price, o.stock, o.url, o.matched_by, o.fetched_at
    FROM offers o JOIN shops s ON s.slug = o.shop WHERE o.phone_slug = ?
    ORDER BY o.storage, o.price IS NULL, o.price`);
  const latestRun = db.prepare('SELECT * FROM runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1');
  const seen = db.prepare(`
    SELECT g.shop, s.name AS shop_name, g.title, g.price, g.stock, g.outcome, g.url FROM sightings g JOIN shops s ON s.slug = g.shop
    WHERE g.run_id = ? AND g.outcome != 'written' AND g.title IS NOT NULL ORDER BY g.outcome, g.shop`);
  const seenForPhone = db.prepare(`
    SELECT g.shop, s.name AS shop_name, g.title, g.price, g.stock, g.outcome FROM sightings g JOIN shops s ON s.slug = g.shop
    WHERE g.run_id = ? AND g.outcome = 'out_of_stock' AND g.slug = ?`);

  return {
    phones() {
      return phones.all().map((p) => ({
        ...p,
        lowestShop: p.lowest != null ? lowestShop.get(p.slug, p.storage, p.lowest)?.name ?? null : null,
      }));
    },
    phone(slug) {
      const p = phone.get(slug);
      if (!p) return null;
      const run = latestRun.get();
      return { ...p, offers: offers.all(slug), outOfStock: run ? seenForPhone.all(run.id, slug) : [] };
    },
    run() {
      const run = latestRun.get();
      if (!run) return null;
      return { id: run.id, startedAt: run.started_at, finishedAt: run.finished_at, status: run.status, reason: run.reason, summary: JSON.parse(run.summary || '{}'), notWritten: seen.all(run.id) };
    },
  };
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': type.startsWith('application/json') ? 'no-store' : 'public, max-age=3600' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

export function startServer({ port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1', db = openDb() } = {}) {
  const a = api(db);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = decodeURIComponent(url.pathname);
    try {
      if (path === '/api/health') return send(res, 200, { ok: true });
      if (path === '/api/phones') return send(res, 200, a.phones());
      if (path.startsWith('/api/phones/')) {
        const p = a.phone(path.slice('/api/phones/'.length));
        return p ? send(res, 200, p) : send(res, 404, { error: 'not found' });
      }
      if (path === '/api/run') return send(res, 200, a.run() ?? { error: 'no run yet' });
      if (path.startsWith('/api/')) return send(res, 404, { error: 'not found' });

      if (!existsSync(DIST)) {
        return send(res, 503, 'The front-end is not built yet. Run "npm run build" (or "npm run setup") and reload.', 'text/plain; charset=utf-8');
      }
      const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
      const inDist = file.startsWith(DIST) && existsSync(file) && extname(file);
      const target = inDist ? file : join(DIST, 'index.html');
      const body = await readFile(target);
      res.writeHead(200, {
        'content-type': TYPES[extname(target)] || 'application/octet-stream',
        'cache-control': target.includes(`${join(DIST, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      res.end(body);
    } catch (err) {
      send(res, 500, { error: String(err.message || err) });
    }
  });
  server.listen(port, host);
  return {
    url: `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`,
    ready: new Promise((r, j) => { server.once('listening', r); server.once('error', j); }),
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = startServer();
  await s.ready;
  console.log(`Price comparator: ${s.url}`);
}
