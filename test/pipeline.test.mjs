import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../engine/adapters.mjs';
import { openDb } from '../engine/db.mjs';
import { runPipeline } from '../engine/pipeline.mjs';
import { startShops } from '../demo-shops/server.mjs';
import { api } from '../server/index.mjs';

test('a full run against the demo shops, into an in-memory database', async () => {
  const shops = startShops();
  await shops.ready;
  try {
    const db = openDb(':memory:');
    const summary = await runPipeline({ catalog: loadCatalog(), db });
    assert.equal(summary.listings, 29);
    assert.equal(summary.offersWritten, 21);
    assert.deepEqual(summary.verdict, { status: 'partial', reason: 'degraded_source' });

    const a = api(db);
    const phones = a.phones();
    assert.equal(phones.length, 10);
    const a56 = a.phone('samsung-galaxy-a56');
    assert.deepEqual(a56.offers.map((o) => [o.shop, o.price]), [['marketplace', 44990], ['shop-b', 46500], ['shop-a', 47999]]);
    const pixel = a.phone('google-pixel-9');
    assert.deepEqual(pixel.outOfStock.map((s) => s.shop), ['shop-a']);

    const run = a.run();
    const reasons = Object.fromEntries(run.notWritten.map((g) => [g.title, g.outcome]));
    assert.equal(reasons['Redmi Note 14 Pro 4G 8/256'], 'network_mismatch');
    assert.equal(reasons['Samsung Galaxy S25 Ultra Copy Master 16/512'], 'marketplace_only');
    assert.equal(reasons['Wireless Earbuds Pro'], 'not_a_phone');
    assert.equal(a.phone('no-such-phone'), null);
  } finally {
    await shops.close();
  }
});
