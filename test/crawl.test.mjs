/* What a run may forget. One made-up shop on a local port that can break in every way a real one does. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalog } from '../engine/adapters.mjs';
import { crawlShop } from '../engine/crawl.mjs';
import { openDb } from '../engine/db.mjs';
import { runPipeline } from '../engine/pipeline.mjs';

const A56 = ['/x/a56', 'Samsung Galaxy A56 5G 8/256', '৳47,999'];
const ONEPLUS = ['/x/op13', 'OnePlus 13 12/256', '৳89,999'];
const tile = ([href, title, price, stock = 'In stock']) =>
  `<li><a href="${href}">${title}</a>${price ? `<b class="price">${price}</b>` : ''}<i class="stock">${stock}</i></li>`;
const list = (items, next) => `<ul>${items.map(tile).join('')}</ul>${next ? `<a class="next" href="${next}">next</a>` : ''}`;
const product = (name, variant, price) => `<script type="application/ld+json">${JSON.stringify({
  '@type': 'Product', name, offers: [{ name: variant, price, priceCurrency: 'BDT', availability: 'https://schema.org/InStock' }] })}</script>`;

const HEALTHY = {
  '/robots.txt': 'User-agent: *\nDisallow: /private\n',
  '/list/1': list([A56], '/list/2'),
  '/list/2': list([ONEPLUS]),
  '/cards': list([['/p/a56', 'A56'], ['/p/op13', 'OnePlus 13']]),
  '/p/a56': product('Samsung Galaxy A56 5G', '8GB/256GB', 47999),
  '/p/op13': product('OnePlus 13', '12GB/256GB', 89999),
};
let site = {};
let server;
let elsewhere;
let tiles;
let cards;
let other;

const listen = (handler) => new Promise((resolve) => {
  const s = createServer(handler).listen(0, '127.0.0.1', () => resolve(s));
});
before(async () => {
  server = await listen((req, res) => {
    const page = site[req.url];
    if (page === 'drop') return res.destroy();
    if (page === undefined) return res.writeHead(404).end();
    if (typeof page === 'number') return res.writeHead(page).end('error');
    if (page.to) return res.writeHead(302, { location: page.to }).end();
    return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  });
  elsewhere = await listen((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(list([ONEPLUS])));
  const shared = {
    port: server.address().port, lang: 'en', currency: 'BDT', tile: 'li', title: { select: 'a' }, href: { select: 'a', attr: 'href' },
    next: { select: 'a.next', attr: 'href' }, blockedMarkers: ['verify you are human'],
  };
  tiles = { ...shared, slug: 'tiles', name: 'Tiles', start: ['/list/1'], price: { select: '.price' }, stock: { select: '.stock', out: ['sold out'] } };
  cards = { ...shared, slug: 'cards', name: 'Cards', start: ['/cards'], mode: 'product-jsonld' };
  other = { ...tiles, slug: 'other', name: 'Other', port: elsewhere.address().port };
});
after(() => {
  server.close();
  elsewhere.close();
});

const offers = (db, shop) => db.prepare('SELECT phone_slug AS slug, price, fetched_at FROM offers WHERE shop = ? ORDER BY phone_slug').all(shop);
const slugs = (db, shop) => offers(db, shop).map((o) => o.slug);
const BOTH = ['oneplus-13', 'samsung-galaxy-a56'];
async function run(db, adapters, changes = {}) {
  site = { ...HEALTHY, ...changes };
  return runPipeline({ catalog: loadCatalog(), adapters, db });
}

const BROKEN = {
  'a bot check': '<h1>Please verify you are human</h1>',
  'a server error': 500,
  'a missing page': 404,
  'a dropped connection': 'drop',
  'a new design': '<div>nothing the adapter knows</div>',
};
for (const [what, page] of Object.entries(BROKEN)) {
  for (const [mode, path] of [['tiles', '/list/2'], ['cards', '/p/op13']]) {
    test(`${mode}: ${what} on one page keeps that page's offer and its date`, async () => {
      const db = openDb(':memory:');
      const adapter = mode === 'tiles' ? tiles : cards;
      const first = await run(db, [adapter]);
      assert.equal(first.verdict.status, 'ok');
      assert.equal(first.shops[0].complete, true);
      const [before] = offers(db, mode);
      await new Promise((r) => setTimeout(r, 5));
      const second = await run(db, [adapter], { [path]: page });
      assert.notEqual(second.verdict.status, 'ok');
      assert.equal(second.shops[0].complete, false);
      assert.deepEqual(slugs(db, mode), BOTH);
      const [kept, seenAgain] = offers(db, mode);
      assert.deepEqual(kept, before);
      assert.ok(seenAgain.fetched_at > before.fetched_at);
    });
  }
}

test('a phone that is gone from a shop that was read completely is removed', async () => {
  const db = openDb(':memory:');
  await run(db, [tiles]);
  await run(db, [tiles], { '/list/1': list([A56]) });
  assert.deepEqual(slugs(db, 'tiles'), ['samsung-galaxy-a56']);
});

test('an offer that was read again as sold out goes, even when another page failed', async () => {
  const db = openDb(':memory:');
  await run(db, [tiles]);
  await run(db, [tiles], { '/list/1': list([[...A56, 'Sold out']], '/list/2'), '/list/2': 500 });
  assert.deepEqual(slugs(db, 'tiles'), ['oneplus-13']);
});

test('one shop that is down does not stop the others', async () => {
  const db = openDb(':memory:');
  const s = await run(db, [tiles, other], { '/list/1': 'drop' });
  assert.deepEqual(s.shops.map((h) => [h.slug, h.complete]), [['tiles', false], ['other', true]]);
  assert.deepEqual(slugs(db, 'other'), ['oneplus-13']);
  assert.equal(s.verdict.status, 'partial');
});

test('every shop down is an error, the run is finished and nothing is lost', async () => {
  const db = openDb(':memory:');
  await run(db, [tiles]);
  const s = await run(db, [tiles], { '/robots.txt': 'drop' });
  assert.deepEqual(s.verdict, { status: 'error', reason: 'discovery_empty' });
  assert.deepEqual(slugs(db, 'tiles'), BOTH);
  assert.equal(db.prepare('SELECT count(*) AS n FROM runs WHERE finished_at IS NULL').get().n, 0);
});

test('a crash in our own code finishes the run as an error', async () => {
  const db = openDb(':memory:');
  site = HEALTHY;
  await assert.rejects(runPipeline({ catalog: loadCatalog(), adapters: [tiles], db, today: 'not a date', log: () => { throw new Error('bug'); } }));
  assert.deepEqual({ ...db.prepare('SELECT status, reason, finished_at IS NOT NULL AS done FROM runs').get() }, { status: 'error', reason: 'run_crashed', done: 1 });
});

const kinds = async (changes, opts, adapter = tiles) => {
  site = { ...HEALTHY, ...changes };
  const r = await crawlShop(adapter, opts);
  assert.equal(r.complete, r.flags.length === 0);
  return [r.flags.map((f) => f.kind), r.listings.length];
};

test('robots.txt: missing allows, a server error or a refusal does not', async () => {
  assert.deepEqual(await kinds({ '/robots.txt': 404 }), [[], 2]);
  for (const status of [500, 503, 401, 403, 429]) {
    assert.deepEqual(await kinds({ '/robots.txt': status }), [['discovery_robots_unavailable'], 0], String(status));
  }
  assert.deepEqual(await kinds({ '/robots.txt': 'User-agent: *\nDisallow: /list/2\n' }), [['robots_disallowed'], 1]);
});

test('anything that hides a part of the shop makes the crawl incomplete', async () => {
  assert.deepEqual(await kinds({}, { maxPages: 1 }), [['discovery_page_cap'], 1]);
  assert.deepEqual(await kinds({ '/list/2': list([ONEPLUS], '/list/1') }), [['discovery_page_loop'], 2]);
  assert.deepEqual(await kinds({ '/list/2': list([ONEPLUS], '/list/2') }), [[], 2]);     // the last page links to itself
  assert.deepEqual(await kinds({ '/list/2': { to: `http://127.0.0.1:${elsewhere.address().port}/list/1` } }), [['discovery_left_the_shop'], 1]);
  assert.deepEqual(await kinds({ '/list/2': list([[ONEPLUS[0], ONEPLUS[1], '']]) }), [['discovery_no_listings', 'discovery_unread_tiles'], 1]);
  assert.deepEqual(await kinds({ '/p/op13': '<script type="application/ld+json">null</script>' }, {}, cards), [['discovery_no_offers'], 1]);
});

test('more runs on a saved file add no duplicates, also when nobody states the RAM', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pc-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const catalog = loadCatalog().map((p) => ({ ...p, ram: null }));
  for (const href of ['/x/a56', '/x/a56-new', '/x/a56']) {
    const db = openDb(join(dir, 'demo.db'));
    site = { ...HEALTHY, '/list/1': list([[href, 'Samsung Galaxy A56 5G 256GB', '৳47,999']], '/list/2'), '/list/2': 500 };
    await runPipeline({ catalog, adapters: [tiles], db });
    const rows = db.prepare('SELECT ram, price, url FROM offers').all();
    db.close();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].ram, 0);
    assert.ok(rows[0].url.endsWith(href));
  }
});
