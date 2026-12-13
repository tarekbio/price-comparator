/* One run: crawl -> decide -> write -> verdict.
 *
 * The decisions are engine/match.mjs `decide()`, unchanged from the production
 * matcher: an offer is written only for a phone that is already in the catalogue;
 * a marketplace never adds a phone alone; a 4G tile never lands on the 5G phone;
 * an out-of-stock reading changes nothing. Everything that was NOT written is kept
 * as a sighting with its reason, so the run report can show why.
 */
import { loadAdapters, shopBase } from './adapters.mjs';
import { crawlAll } from './crawl.mjs';
import { openDb, seedCatalog } from './db.mjs';
import { buildIndex, decide, matchListing, normaliseTitle } from './match.mjs';
import { runVerdict } from './verdict.mjs';

/** Minimum priced sellers before a phone that is not in the catalogue counts as a new-phone candidate. */
export const MIN_PRICED_SELLERS = 2;

const OUTCOME = {
  offer_upsert: 'written',
  skip_no_brand: 'not_a_phone',
  network_mismatch: 'network_mismatch',
  ambiguous: 'ambiguous',
  skip_no_storage: 'no_storage',
  variant_collision: 'variant_collision',
  skip_marketplace_only: 'marketplace_only',
  skip_no_evidence: 'single_seller',
};

/** The outcome for every listing, from the actions that cite it. */
export function outcomes(listings, actions, index) {
  const byListing = new Map();
  for (const a of actions) {
    const outcome = OUTCOME[a.action] || (a.action.startsWith('phone_add') ? 'new_phone_candidate' : a.action);
    for (const l of a.evidence || []) if (!byListing.has(l)) byListing.set(l, { outcome, slug: a.slug || null, detail: a.reason || null });
  }
  return listings.map((l) => {
    if (byListing.has(l)) return byListing.get(l);
    if (l.stock !== 'out') return { outcome: 'not_written', slug: null, detail: null };
    /* Out of stock: decide() writes nothing, but the phone page can still say who has run out. */
    const hit = index ? matchListing(normaliseTitle(l.title, { extraColours: index.colours }), index) : {};
    return { outcome: 'out_of_stock', slug: hit.slug || null, detail: null };
  });
}

export async function runPipeline({ catalog, adapters = loadAdapters(), db = openDb(), log = () => {}, today } = {}) {
  const startedAt = new Date().toISOString();
  seedCatalog(db, catalog, adapters.map((a) => ({ ...a, baseUrl: shopBase(a) })));
  const runId = Number(db.prepare('INSERT INTO runs (started_at) VALUES (?)').run(startedAt).lastInsertRowid);

  log('Crawling the shops:');
  const hosts = await crawlAll({ adapters, log });
  const listings = hosts.flatMap((h) => h.listings);
  const flags = hosts.flatMap((h) => h.flags);

  const index = buildIndex(catalog);
  const { actions, stats } = decide(listings, index, { minPricedSellers: MIN_PRICED_SELLERS, ...(today ? { today } : {}) });

  const fetchedAt = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO offers (phone_slug, shop, ram, storage, colour, title, price, old_price, stock, url, matched_by, run_id, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(phone_slug, shop, storage, ram, colour) DO UPDATE SET
      title=excluded.title, price=excluded.price, old_price=excluded.old_price, stock=excluded.stock,
      url=excluded.url, matched_by=excluded.matched_by, run_id=excluded.run_id, fetched_at=excluded.fetched_at`);
  const sight = db.prepare('INSERT INTO sightings (run_id, shop, title, url, price, stock, outcome, slug, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM offers WHERE shop IN (' + hosts.filter((h) => h.listings.length).map(() => '?').join(',') + ')')
      .run(...hosts.filter((h) => h.listings.length).map((h) => h.slug));
    let written = 0;
    for (const a of actions) {
      if (a.action !== 'offer_upsert') continue;
      const l = a.evidence?.[0] || {};
      upsert.run(a.slug, a.sellerSlug, a.variant.ram ?? null, a.variant.storage, a.variant.color || 'Default', l.title || '', a.price ?? null, l.oldPrice ?? null, a.stock, a.productPageUrl || l.href || null, a.matchedBy || null, runId, fetchedAt);
      written += 1;
    }
    const outs = outcomes(listings, actions, index);
    listings.forEach((l, i) => sight.run(runId, l.seller, l.title, l.href, l.price, l.stock, outs[i].outcome, outs[i].slug, outs[i].detail));

    const verdict = runVerdict({ discovery: { hosts }, pricesRan: false, flags });
    const summary = {
      runId,
      verdict,
      shops: hosts.map((h) => ({ slug: h.slug, pages: h.pages, listings: h.listings.length, flags: h.flags })),
      listings: listings.length,
      offersWritten: written,
      stats,
      notWritten: outs.reduce((m, o) => (o.outcome === 'written' ? m : { ...m, [o.outcome]: (m[o.outcome] || 0) + 1 }), {}),
    };
    db.prepare('UPDATE runs SET finished_at = ?, status = ?, reason = ?, summary = ? WHERE id = ?')
      .run(new Date().toISOString(), verdict.status, verdict.reason, JSON.stringify(summary), runId);
    db.exec('COMMIT');
    log(`Run ${runId}: ${listings.length} listings read, ${written} offers written, status ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
    return summary;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
