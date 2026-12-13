/* The whole demo in one command:
 *   1. start the four demo shops (ports 4101-4104)
 *   2. crawl them into a fresh data/demo.db
 *   3. serve the API and the React app on http://localhost:3000
 *
 *   node scripts/demo.mjs           run until Ctrl+C
 *   node scripts/demo.mjs --smoke   check every step end to end, then exit (used by CI)
 */
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadCatalog, ROOT } from '../engine/adapters.mjs';
import { DEFAULT_DB, openDb } from '../engine/db.mjs';
import { runPipeline } from '../engine/pipeline.mjs';
import { startShops } from '../demo-shops/server.mjs';
import { startServer } from '../server/index.mjs';

const smoke = process.argv.includes('--smoke');

if (!existsSync(join(ROOT, 'web', 'dist', 'index.html'))) {
  console.error('The front-end is not built. Run "npm run setup" first (it installs and builds).');
  process.exit(1);
}

for (const f of [DEFAULT_DB, `${DEFAULT_DB}-wal`, `${DEFAULT_DB}-shm`]) rmSync(f, { force: true });
const db = openDb();

const shops = startShops();
await shops.ready;
console.log('1. Demo shops are up:');
for (const u of shops.urls) console.log(`   ${u}`);

console.log('2. Crawling them:');
const summary = await runPipeline({ catalog: loadCatalog(), db, log: (s) => console.log(`   ${s.trim()}`) });

const server = startServer({ db, port: Number(process.env.PORT || 3000) });
await server.ready;
console.log(`3. Price comparator: ${server.url}`);

if (smoke) {
  const fail = (msg) => {
    console.error(`SMOKE FAILED: ${msg}`);
    process.exitCode = 1;
  };
  const get = async (p) => {
    const r = await fetch(server.url + p);
    return { status: r.status, type: r.headers.get('content-type') || '', body: await r.text() };
  };
  const phones = JSON.parse((await get('/api/phones')).body);
  const priced = phones.filter((p) => p.lowest != null);
  if (phones.length !== 10) fail(`expected 10 phones, got ${phones.length}`);
  if (priced.length < 9) fail(`expected at least 9 phones with a price, got ${priced.length}`);
  const a56 = JSON.parse((await get('/api/phones/samsung-galaxy-a56')).body);
  if (a56.offers?.length !== 3) fail(`Galaxy A56: expected 3 offers, got ${a56.offers?.length}`);
  if (a56.offers?.[0]?.price !== 44990) fail(`Galaxy A56: expected the cheapest at 44990, got ${a56.offers?.[0]?.price}`);
  const run = JSON.parse((await get('/api/run')).body);
  if (run.status !== 'partial' || run.reason !== 'degraded_source') fail(`run verdict: expected partial/degraded_source (the marketplace captcha), got ${run.status}/${run.reason}`);
  if (summary.offersWritten !== 21) fail(`expected 21 offers written, got ${summary.offersWritten}`);
  const home = await get('/');
  if (home.status !== 200 || !home.type.includes('text/html') || !home.body.includes('<div id="root">')) fail('GET / did not return the app');
  const deep = await get('/phone/google-pixel-9');
  if (deep.status !== 200 || !deep.body.includes('<div id="root">')) fail('a deep link did not fall back to the app');
  console.log(process.exitCode ? 'Smoke test failed.' : `Smoke test passed: ${phones.length} phones, ${priced.length} priced, ${summary.offersWritten} offers, run ${run.status} (${run.reason}).`);
  await server.close();
  await shops.close();
  db.close();
} else {
  console.log('   Open it in your browser. Press Ctrl+C to stop.');
  const stop = async () => {
    await server.close();
    await shops.close();
    db.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
