/* Read every shop in adapters/ and return the listings, the way a polite crawler does:
 * robots.txt first, one request at a time per shop, a page cap, and a bot check is a
 * flag on the run, never something to get around.
 *
 * Every page that was not read leaves a flag. A shop is `complete` only when it has none:
 * every list page and every product page came back, held listings and could be read. The
 * pipeline removes offers only for complete shops, because a page nobody read says nothing.
 *
 *   node engine/crawl.mjs            crawl the demo shops, write data/demo.db, print the verdict
 *   node engine/crawl.mjs --json     the same, and print the whole run summary as JSON
 */
import { loadAdapters, loadCatalog, shopBase } from './adapters.mjs';
import { extractJsonLd, extractTiles, isBlocked } from './extract.mjs';
import { robotsVerdict } from './robots.mjs';

const UA = 'price-comparator-demo/0.1 (+https://github.com/tarekbio/price-comparator)';
const MAX_PAGES = 10;

async function get(url, { timeoutMs = 8000 } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, body: await res.text(), url: res.url || url };
}

/** Crawl one shop. Never throws for the shop's own faults. Returns `{ slug, listings, flags, pages, complete }`. */
export async function crawlShop(adapter, { base = shopBase(adapter), log = () => {}, timeoutMs, maxPages = MAX_PAGES } = {}) {
  const flags = [];
  const listings = [];
  let pages = 0;
  const flag = (kind, more = {}) => flags.push({ kind, host: adapter.slug, ...more });
  const done = () => {
    for (const l of listings) if (l.href && l.href.startsWith('/')) l.href = base + l.href;
    log(`  ${adapter.slug}: ${listings.length} listings from ${pages} pages${flags.length ? `, ${flags.length} flag(s)` : ''}`);
    return { slug: adapter.slug, listings, flags, pages, complete: flags.length === 0 };
  };

  /** One page's HTML, or null after a flag that says why not. `down` ends the crawl of this shop. */
  let down = false;
  const readPage = async (path) => {
    let page;
    try {
      page = await get(base + path, { timeoutMs });
    } catch (err) {
      down = true;
      flag('discovery_unreachable', { path, detail: String(err.message || err) });
      return null;
    }
    pages += 1;
    if (page.status !== 200) flag('discovery_http_error', { path, status: page.status });
    else if (new URL(page.url).origin !== new URL(base).origin) flag('discovery_left_the_shop', { path });
    else if (isBlocked(page.body, adapter)) flag('discovery_blocked', { path });
    else return page.body;
    return null;
  };

  /* RFC 9309, 2.3.1: a missing robots.txt allows everything, a server error allows nothing.
     A robots.txt that is itself refused (401, 403, 429) is taken as a no too, which the RFC does not ask for. */
  let robots = '';
  try {
    const r = await get(`${base}/robots.txt`, { timeoutMs });
    if (r.status === 200) robots = r.body;
    else if (r.status >= 500 || [401, 403, 429].includes(r.status)) {
      flag('discovery_robots_unavailable', { status: r.status });
      return done();
    }
  } catch (err) {
    flag('discovery_unreachable', { path: '/robots.txt', detail: String(err.message || err) });
    return done();
  }
  const allowed = (path) => {
    const v = robotsVerdict(robots, path);
    if (!v.allowed) flag('robots_disallowed', { path });
    return v.allowed;
  };

  for (const start of adapter.start) {
    let path = start;
    const seen = new Set();
    while (path && !down) {
      if (seen.has(path)) {
        flag('discovery_page_loop', { path });
        break;
      }
      if (seen.size >= maxPages) {
        flag('discovery_page_cap', { path, cap: maxPages });
        break;
      }
      seen.add(path);
      if (!allowed(path)) break;
      const body = await readPage(path);
      if (body === null) {
        if (flags.at(-1).kind === 'discovery_blocked') log(`  ${adapter.slug}: ${path} is a bot check, stopping this shop's pages here`);
        break;
      }
      const { listings: tiles, next, unread } = extractTiles(body, adapter);
      if (!tiles.length) flag('discovery_no_listings', { path });
      if (unread) flag('discovery_unread_tiles', { path, count: unread });
      if (adapter.mode !== 'product-jsonld') listings.push(...tiles);
      else {
        for (const tile of tiles) {
          if (down) break;
          if (!tile.href) flag('discovery_no_link', { path, title: tile.title });
          if (!tile.href || !allowed(tile.href)) continue;
          const product = await readPage(tile.href);
          if (product === null) continue;
          const offers = extractJsonLd(product, adapter, tile.href);
          if (!offers.length) flag('discovery_no_offers', { path: tile.href });
          listings.push(...offers);
        }
      }
      path = next === path ? null : next; // a last page that links to itself is the end
    }
    if (down) break;
  }
  return done();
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
