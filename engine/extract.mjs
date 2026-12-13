/* Read listings out of one shop page, driven by the shop's adapter (adapters/*.json).
 *
 * Pure functions over HTML text, so the evals can run them on saved pages with no
 * network. The fetching and the decisions live in crawl.mjs and pipeline.mjs.
 *
 * A listing is `{ seller, title, href, price, oldPrice, stock }` where stock is one of
 * 'in' | 'out' | 'coming_soon' | 'unknown' and price is whole taka or null.
 * A price we cannot read is null, never a guess: "TBA" and "call for price" are null.
 */
import { parse } from 'node-html-parser';
import { asciiDigits } from './match.mjs';

const text = (node) => (node ? node.textContent.replace(/\s+/g, ' ').trim() : '');

function pick(root, rule) {
  if (!rule || !rule.select) return '';
  const node = root.querySelector(rule.select);
  if (!node) return '';
  return rule.attr ? node.getAttribute(rule.attr) || '' : text(node);
}

/** "47,999৳" · "৳ ৪৬,৫০০" · "From ৳122,000" -> 47999 / 46500 / 122000. Anything else -> null. */
export function parsePrice(raw) {
  if (raw == null) return null;
  const s = asciiDigits(String(raw));
  const m = s.match(/\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Math.round(Number(m[0].replace(/,/g, '')));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Stock from the adapter's words. No stock element at all means the shop shows it as buyable. */
export function parseStock(raw, rule = {}) {
  const s = String(raw || '').toLowerCase();
  if (!s) return rule.select ? 'in' : 'unknown';
  if ((rule.out || []).some((w) => s.includes(w.toLowerCase()))) return 'out';
  if ((rule.coming || []).some((w) => s.includes(w.toLowerCase()))) return 'coming_soon';
  return 'in';
}

/** True when the page is a bot check, not a listing page. */
export function isBlocked(html, adapter) {
  const lower = html.toLowerCase();
  return (adapter.blockedMarkers || []).some((m) => lower.includes(m.toLowerCase()));
}

/** Tiles on a listing page. Returns `{ listings, next }`. */
export function extractTiles(html, adapter) {
  const root = parse(html);
  const listings = [];
  for (const tile of root.querySelectorAll(adapter.tile)) {
    const title = pick(tile, adapter.title);
    if (!title) continue;
    const stockRule = adapter.stock || {};
    listings.push({
      seller: adapter.slug,
      title,
      href: pick(tile, adapter.href) || null,
      price: adapter.price ? parsePrice(pick(tile, adapter.price)) : null,
      oldPrice: adapter.oldPrice ? parsePrice(pick(tile, adapter.oldPrice)) : null,
      stock: parseStock(pick(tile, stockRule), stockRule),
    });
  }
  const next = adapter.next ? pick(root, adapter.next) || null : null;
  return { listings, next };
}

const AVAILABILITY = {
  instock: 'in',
  outofstock: 'out',
  soldout: 'out',
  preorder: 'coming_soon',
  presale: 'coming_soon',
};

/**
 * A product page's schema.org JSON-LD: one listing per Offer. Only the structured data
 * is read. Visible text, hidden or not, never sets a price.
 */
export function extractJsonLd(html, adapter, href = null) {
  const root = parse(html);
  const out = [];
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    let data;
    try {
      data = JSON.parse(script.textContent);
    } catch {
      continue;
    }
    for (const item of [].concat(data['@graph'] || data)) {
      if (!item || item['@type'] !== 'Product') continue;
      for (const offer of [].concat(item.offers || [])) {
        const av = String(offer.availability || '').split('/').pop().toLowerCase();
        out.push({
          seller: adapter.slug,
          title: `${item.name} ${offer.name || ''}`.trim(),
          href,
          price: parsePrice(offer.price),
          oldPrice: null,
          stock: AVAILABILITY[av] || 'unknown',
        });
      }
    }
  }
  return out;
}
