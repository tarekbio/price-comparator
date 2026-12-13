/* Read every shop in adapters/ and return the listings, the way a polite crawler does:
 * robots.txt first, one request at a time per shop, a page cap, and a bot check is a
 * flag on the run, never something to get around.
 *
 *   node engine/crawl.mjs            crawl the demo shops, write data/demo.db, print the verdict
 *   node engine/crawl.mjs --json     the same, and print the whole run summary as JSON
 */
import { loadAdapters, loadCatalog, shopBase } from './adapters.mjs';
import { extractJsonLd, extractTiles, isBlocked } from './extract.mjs';
import { robotsVerdict } from './robots.mjs';

const UA = 'price-comparator-demo/0.1 (+https://github.com/tarekgreens/price-comparator)';
const MAX_PAGES = 10;

async function get(url, { timeoutMs = 8000 } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, body: await res.text() };
}

/** Crawl one shop. Returns `{ slug, listings, flags, pages }`. */
export async function crawlShop(adapter, { base = shopBase(adapter), log = () => {} } = {}) {
  const flags = [];
  const listings = [];
  let pages = 0;

  let robots = '';
  try {
    const r = await get(`${base}/robots.txt`);
    if (r.status === 200) robots = r.body;
  } catch (err) {
    flags.push({ kind: 'discovery_unreachable', host: adapter.slug, detail: String(err.message || err) });
    return { slug: adapter.slug, listings, flags, pages };
  }

  const allowed = (path) => {
    const v = robotsVerdict(robots, path);
    if (!v.allowed) flags.push({ kind: 'robots_disallowed', host: adapter.slug, path });
    return v.allowed;
  };

  for (const start of adapter.start) {
    let path = start;
    const seen = new Set();
    while (path && !seen.has(path) && seen.size < MAX_PAGES) {
      seen.add(path);
      if (!allowed(path)) break;
      const { status, body } = await get(base + path);
      pages += 1;
      if (status !== 200) {
        flags.push({ kind: 'discovery_http_error', host: adapter.slug, path, status });
        break;
      }
      if (isBlocked(body, adapter)) {
        flags.push({ kind: 'discovery_blocked', host: adapter.slug, path });
        log(`  ${adapter.slug}: ${path} is a bot check, stopping this shop's pages here`);
        break;
      }
      const { listings: tiles, next } = extractTiles(body, adapter);
      if (adapter.mode === 'product-jsonld') {
        for (const tile of tiles) {
          if (!tile.href || !allowed(tile.href)) continue;
          const page = await get(base + tile.href);
          pages += 1;
          if (page.status !== 200) continue;
          listings.push(...extractJsonLd(page.body, adapter, tile.href));
        }
      } else {
        listings.push(...tiles);
      }
      path = next;
    }
  }
  for (const l of listings) if (l.href && l.href.startsWith('/')) l.href = base + l.href;
  log(`  ${adapter.slug}: ${listings.length} listings from ${pages} pages${flags.length ? `, ${flags.length} flag(s)` : ''}`);
  return { slug: adapter.slug, listings, flags, pages };
}

export async function crawlAll({ adapters = loadAdapters(), log = () => {} } = {}) {
  const hosts = [];
  for (const a of adapters) hosts.push(await crawlShop(a, { log }));
  return hosts;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { runPipeline } = await import('./pipeline.mjs');
  const summary = await runPipeline({ catalog: loadCatalog(), log: (s) => console.log(s) });
  if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
  process.exitCode = summary.verdict.status === 'error' ? 1 : 0;
}
