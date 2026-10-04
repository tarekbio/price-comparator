/* The run verdict, offline. `node developement/tools/catalogue/verdict-test.mjs`
 * The first case IS the night of 2026-10-02, replayed from its run JSON. */
import { runVerdict } from './verdict.mjs';

let pass = 0;
const fail = [];
const ck = (name, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass += 1;
  else fail.push(`${name}: got ${g}, want ${w}`);
};
const host = (seller, n, status = 'ok') => ({ seller, status, listings: Array.from({ length: n }, () => ({})) });
const okPrices = { targets: 1000, totals: { read: 900 }, status: 'ok', sellers: [] };

// 2026-10-02 exactly: discover crashed (exit 1, no file), prices read 74 of 1250 with
// seven sellers in `error`. It was recorded as partial/degraded_source.
ck(
  '2026-10-02 replay is an error, not partial',
  runVerdict({
    discoverExitOk: false,
    listingsFresh: false,
    discovery: { totals: { listings: 0 }, hosts: [] },
    priceRefresh: { targets: 1250, totals: { read: 74 }, status: 'partial', sellers: [{ status: 'error' }] },
  }),
  { status: 'error', reason: 'discovery_failed' },
);
ck('every host returned 0 listings', runVerdict({ discovery: { hosts: [host('a', 0), host('b', 0, 'captcha')] }, priceRefresh: okPrices }), { status: 'error', reason: 'discovery_empty' });
ck('no hosts at all', runVerdict({ discovery: { hosts: [] }, priceRefresh: okPrices }), { status: 'error', reason: 'discovery_empty' });
ck('the stage named its own failure', runVerdict({ discoverExitOk: false, discovery: { error: { reason: 'browser_launch_failed' }, hosts: [host('a', 0, 'browser_launch_failed')] }, priceRefresh: okPrices }), { status: 'error', reason: 'discovery_browser_launch_failed' });
ck('a stale file from an earlier run is not discovery', runVerdict({ listingsFresh: false, discovery: { hosts: [host('a', 50)] }, priceRefresh: okPrices }), { status: 'error', reason: 'discovery_failed' });
ck('prices read under 20 %', runVerdict({ discovery: { hosts: [host('a', 5)] }, priceRefresh: { targets: 1250, totals: { read: 74 }, status: 'partial', sellers: [] } }), { status: 'error', reason: 'price_refresh_unread' });
ck('prices read under 20 % because of the time cap is partial', runVerdict({ discovery: { hosts: [host('a', 5)] }, priceRefresh: { targets: 1250, totals: { read: 74 }, status: 'partial', sellers: [{ status: 'time_cap' }] }, overCap: true }), { status: 'partial', reason: 'time_cap' });
ck('price stage wrote nothing', runVerdict({ discovery: { hosts: [host('a', 5)] }, priceRefresh: null }), { status: 'error', reason: 'price_refresh_failed' });
ck('price stage said error', runVerdict({ discovery: { hosts: [host('a', 5)] }, priceRefresh: { status: 'error', targets: 10, totals: { read: 0 } } }), { status: 'error', reason: 'price_refresh_failed' });
// what must stay as it was
ck('one captcha host is partial', runVerdict({ discovery: { hosts: [host('a', 5), host('shop-i', 2, 'captcha')] }, flags: [{ kind: 'discovery_captcha' }], priceRefresh: okPrices }), { status: 'partial', reason: 'degraded_source' });
ck('a healthy night is ok', runVerdict({ discovery: { hosts: [host('a', 5)] }, priceRefresh: okPrices }), { status: 'ok', reason: null });
ck('--skip discover --skip prices', runVerdict({ discoverRan: false, pricesRan: false }), { status: 'ok', reason: null });
ck('--skip prices with discovery', runVerdict({ pricesRan: false, discovery: { hosts: [host('a', 3)] } }), { status: 'ok', reason: null });
ck('dry run', runVerdict({ dryRun: true, discovery: { hosts: [] } }), { status: 'dryrun', reason: null });
ck('no-submit', runVerdict({ noSubmit: true, discovery: { hosts: [host('a', 3)] }, priceRefresh: okPrices }), { status: 'partial', reason: 'no_submit' });
ck('small target sets are not judged by share', runVerdict({ discovery: { hosts: [host('a', 3)] }, priceRefresh: { targets: 20, totals: { read: 1 }, status: 'ok', sellers: [] } }), { status: 'ok', reason: null });

ck('a lost write batch is partial, not ok', runVerdict({ discoverRan: false, pricesRan: false, flags: [{ kind: 'write_request_lost' }] }), { status: 'partial', reason: 'writes_lost' });

for (const f of fail) console.log('FAIL', f);
console.log(`\n== verdict test: ${pass} pass / ${fail.length} fail ==`);
process.exit(fail.length ? 1 : 0);
