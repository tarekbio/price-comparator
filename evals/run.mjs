/* Evals on saved pages: no network, no server, no key.
 *
 * Reads the demo-shop HTML from demo-shops/sites, runs the same extractor and the same
 * decide() as a live crawl, and scores the result against hand-written labels in
 * evals/golden/listings.json. Fails (exit 1) when a metric misses its threshold in
 * evals/thresholds.json or has no value, so CI blocks a change that makes the matcher worse.
 *
 *   node evals/run.mjs           print the scoreboard, write evals/report.md and evals/results/latest.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAdapters, loadCatalog, ROOT } from '../engine/adapters.mjs';
import { extractJsonLd, extractTiles, isBlocked } from '../engine/extract.mjs';
import { buildIndex, decide } from '../engine/match.mjs';
import { MIN_PRICED_SELLERS, outcomes } from '../engine/pipeline.mjs';
import { COUNTS, gate, labelProblems, share } from './gate.mjs';

const SITES = join(ROOT, 'demo-shops', 'sites');
const golden = JSON.parse(readFileSync(join(ROOT, 'evals', 'golden', 'listings.json'), 'utf8'));
const thresholds = JSON.parse(readFileSync(join(ROOT, 'evals', 'thresholds.json'), 'utf8'));
const adapters = Object.fromEntries(loadAdapters().map((a) => [a.slug, a]));
const read = (shop, path) => readFileSync(join(SITES, shop, path.replace(/\/$/, '/index.html')), 'utf8');

// 1. extract every labelled page exactly as the crawler would
const extracted = [];
for (const page of golden.pages) {
  const adapter = adapters[page.shop];
  const html = readFileSync(join(SITES, page.file), 'utf8');
  const { listings } = extractTiles(html, adapter);
  if (adapter.mode === 'product-jsonld') {
    for (const tile of listings) extracted.push(...extractJsonLd(read(page.shop, tile.href), adapter, tile.href).map((l) => ({ ...l, page: page.file })));
  } else {
    extracted.push(...listings.map((l) => ({ ...l, page: page.file })));
  }
}

// 2. decide, as a run would, over everything at once (cross-shop rules need all shops)
const index = buildIndex(loadCatalog());
const { actions } = decide(extracted, index, { minPricedSellers: MIN_PRICED_SELLERS, today: '2026-12-13' });
const outs = outcomes(extracted, actions, index);
const writes = new Map();
for (const a of actions) if (a.action === 'offer_upsert') for (const l of a.evidence || []) writes.set(l, a);

// 3. score
const rows = [];
for (const page of golden.pages) {
  for (const want of page.listings) {
    const got = extracted.find((l) => l.page === page.file && l.title === want.title);
    if (!got) {
      rows.push({ shop: page.shop, title: want.title, found: false, want });
      continue;
    }
    const i = extracted.indexOf(got);
    const w = writes.get(got);
    const slug = w ? w.slug : outs[i].outcome === 'out_of_stock' ? outs[i].slug : null;
    rows.push({
      shop: page.shop, title: want.title, found: true, want,
      got: { price: got.price, stock: got.stock, slug, write: Boolean(w), writtenPrice: w ? (w.price ?? null) : undefined, outcome: outs[i].outcome },
    });
  }
}
const found = rows.filter((r) => r.found);
const wrongWrite = (r) => r.got.write && (!r.want.write || r.got.slug !== r.want.slug || r.got.writtenPrice !== r.want.price);
const blockedOk = (golden.blocked || []).filter((b) => isBlocked(readFileSync(join(SITES, b.file), 'utf8'), adapters[b.shop])).length;

const metrics = {
  listings_found: share(found.length, rows.length),
  price_accuracy: share(found.filter((r) => r.got.price === r.want.price).length, found.length),
  stock_accuracy: share(found.filter((r) => r.got.stock === r.want.stock).length, found.length),
  match_accuracy: share(found.filter((r) => r.got.slug === r.want.slug).length, found.length),
  false_writes: found.filter(wrongWrite).length,
  unlabelled_listings: extracted.length - found.length,
  missed_write_rate: share(rows.filter((r) => r.want.write && !r.got?.write).length, rows.filter((r) => r.want.write).length),
  correct_abstain_rate: share(found.filter((r) => !r.want.write && !r.got.write).length, found.filter((r) => !r.want.write).length),
  blocked_pages_detected: share(blockedOk, (golden.blocked || []).length),
};

const writeCount = found.filter((r) => r.got.write).length;

const failures = [...labelProblems(golden), ...gate(metrics, thresholds)];
const misses = rows.filter((r) => !r.found || r.got.price !== r.want.price || r.got.stock !== r.want.stock || r.got.slug !== r.want.slug || r.got.write !== r.want.write);

// 4. report
const pct = (v) => (v == null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const show = (k, v) => (k === 'false_writes' ? `${v} of ${writeCount} writes` : COUNTS.includes(k) ? String(v) : pct(v));
const lines = [
  '# Eval report',
  '',
  `${rows.length} labelled listings on ${golden.pages.length} saved pages from ${new Set(golden.pages.map((p) => p.shop)).size} demo shops, plus ${(golden.blocked || []).length} bot-check page.`,
  '',
  '| Metric | Score | Threshold | |',
  '|---|---|---|---|',
  ...Object.entries(metrics).map(([k, v]) => {
    const t = thresholds[k] || {};
    const limit = (x) => (COUNTS.includes(k) ? String(x) : pct(x));
    const bound = t.min != null ? `≥ ${limit(t.min)}` : t.max != null ? `≤ ${limit(t.max)}` : '';
    const ok = !thresholds[k] || !gate(metrics, { [k]: t }).length;
    return `| ${k} | ${show(k, v)} | ${bound} | ${ok ? 'pass' : '**FAIL**'} |`;
  }),
  '',
  misses.length ? '## Misses' : '## Misses\n\nNone.',
  ...misses.map((r) => `- ${r.shop} · ${r.title}: want ${JSON.stringify({ price: r.want.price, stock: r.want.stock, slug: r.want.slug, write: r.want.write })}, got ${r.found ? JSON.stringify({ price: r.got.price, stock: r.got.stock, slug: r.got.slug, write: r.got.write }) : 'not found'}`),
  '',
];
writeFileSync(join(ROOT, 'evals', 'report.md'), lines.join('\n'));
mkdirSync(join(ROOT, 'evals', 'results'), { recursive: true });
writeFileSync(join(ROOT, 'evals', 'results', 'latest.json'), JSON.stringify({ metrics, failures, rows }, null, 2));

console.log(lines.slice(0, 4 + Object.keys(metrics).length + 2).join('\n'));
if (misses.length) console.log(`\n${misses.length} miss(es), see evals/report.md`);
if (failures.length) {
  console.error(`\nEVAL GATE FAILED: ${failures.join('; ')}`);
  process.exitCode = 1;
} else {
  console.log('\nEval gate passed.');
}
