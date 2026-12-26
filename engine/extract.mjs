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

const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const TAKA = String.raw`(?:৳|\b(?:tk|bdt|taka)\b\.?|টাকা)`;
const TAKA_PRICE = new RegExp(`${TAKA}\\s*${NUM}|${NUM}\\s*(?:৳|(?:tk|bdt|taka)\\b|টাকা)`, 'i');
const OTHER_CURRENCY = /[$€£₹¥]|\b(?:usd|eur|gbp|inr|aed|sar|cny|rs)(?![a-z])/i;

/**
 * "47,999৳" · "৳ ৪৬,৫০০" · "From ৳122,000" -> 47999 / 46500 / 122000. Anything else -> null.
 * The figure beside a taka sign wins. A figure with no currency counts only when the shop's adapter
 * says its prices are in taka (`"currency": "BDT"`), and a price in another currency never does.
 */
export function parsePrice(raw, currency = null) {
  if (raw == null) return null;
  const s = asciiDigits(String(raw));
  const taka = s.match(TAKA_PRICE);
  const bare = !taka && currency === 'BDT' && !OTHER_CURRENCY.test(s) ? s.match(new RegExp(NUM)) : null;
  const figure = taka ? taka[1] ?? taka[2] : bare?.[1];
  if (!figure) return null;
  const n = Math.round(Number(figure.replace(/,/g, '')));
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

/** Tiles on a listing page. Returns `{ listings, next, unread }`, where unread counts
 * tiles without a title and tiles on sale without a price element. "Call for price" is a text, so it is read. */
export function extractTiles(html, adapter) {
  const root = parse(html);
  const listings = [];
  let unread = 0;
  for (const tile of root.querySelectorAll(adapter.tile)) {
    const title = pick(tile, adapter.title);
    if (!title) {
      unread += 1;
      continue;
    }
    const stockRule = adapter.stock || {};
    const stock = parseStock(pick(tile, stockRule), stockRule);
    const price = adapter.price ? pick(tile, adapter.price) : '';
    if (adapter.price && !price && (stock === 'in' || stock === 'unknown')) {
      unread += 1;
      continue;
    }
    listings.push({
      seller: adapter.slug,
      title,
      href: pick(tile, adapter.href) || null,
      price: parsePrice(price, adapter.currency),
      oldPrice: adapter.oldPrice ? parsePrice(pick(tile, adapter.oldPrice), adapter.currency) : null,
      stock,
    });
  }
  const next = adapter.next ? pick(root, adapter.next) || null : null;
  return { listings, next, unread };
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
    for (const item of [].concat(data?.['@graph'] || data)) {
      if (!item || item['@type'] !== 'Product') continue;
      for (const offer of [].concat(item.offers || [])) {
        if (!offer || typeof offer !== 'object') continue;
        const currency = offer.priceCurrency || adapter.currency;
        const av = String(offer.availability || '').split('/').pop().toLowerCase();
        out.push({
          seller: adapter.slug,
          title: `${item.name} ${offer.name || ''}`.trim(),
          href,
          price: String(currency).toUpperCase() === 'BDT' ? parsePrice(offer.price, 'BDT') : null,
          oldPrice: null,
          stock: AVAILABILITY[av] || 'unknown',
        });
      }
    }
  }
  return out;
}
