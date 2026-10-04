/* The run's verdict, as a pure function so it can be tested (verdict-test.mjs).
 *
 * THE LESSON OF 2026-10-02. Discovery crashed before it read a page (Chromium's launch
 * timed out), wrote no listings file, and run.mjs ignored the child's exit code and
 * read the missing file as `{ totals: { listings: 0 }, hosts: [] }`. No host was
 * flagged because there were no hosts, so the night was recorded as
 * `discovered=0 … status=partial reason=degraded_source` — the same words a night with
 * one captcha'd seller gets — and `offers_refreshed=1250` counted the TARGETS, while 74
 * pages were actually read. A stage that produced nothing is an ERROR with a name.
 *
 *   error      discovery_failed            the stage exited non-zero / wrote no fresh file
 *              discovery_<reason>          the stage said why (browser_launch_failed, …)
 *              discovery_empty             it ran, and every host returned 0 listings
 *              price_refresh_failed        the stage wrote nothing, or said `error`
 *              price_refresh_unread        fewer than 20 % of the targets were read
 *                                          (and not because of the time cap)
 *   partial    degraded_source | no_submit | time_cap
 *   dryrun / ok
 *
 * `error` is not a success for the wrapper's every-3-days marker, so the next night
 * runs again instead of waiting three days behind a night that did nothing.
 */

export const MIN_READ_SHARE = 0.2;

export function runVerdict({
  discoverRan = true,
  discoverExitOk = true,
  listingsFresh = true,
  discovery = null,
  pricesRan = true,
  priceRefresh = null,
  flags = [],
  noSubmit = false,
  dryRun = false,
  overCap = false,
} = {}) {
  if (dryRun) return { status: 'dryrun', reason: null };

  if (discoverRan) {
    const hosts = discovery?.hosts || [];
    const named = discovery?.error?.reason;
    if (named) return { status: 'error', reason: `discovery_${named}` };
    if (!discoverExitOk && !listingsFresh) return { status: 'error', reason: 'discovery_failed' };
    if (!listingsFresh) return { status: 'error', reason: 'discovery_failed' };
    const total = hosts.reduce((n, h) => n + (h.listings?.length ?? h.listingCount ?? 0), 0);
    if (hosts.length === 0 || total === 0) return { status: 'error', reason: 'discovery_empty' };
  }

  if (pricesRan) {
    if (!priceRefresh || priceRefresh.status === 'error' || priceRefresh.status === 'aborted') {
      return { status: 'error', reason: 'price_refresh_failed' };
    }
    const targets = priceRefresh.targets || 0;
    const read = priceRefresh.totals?.read ?? 0;
    const capped = (priceRefresh.sellers || []).some((s) => s.status === 'time_cap');
    if (targets >= 50 && !capped && read / targets < MIN_READ_SHARE) {
      return { status: 'error', reason: 'price_refresh_unread' };
    }
  }

  /* 2026-10-04: three offer batches came back 502 during a platform restart, nothing
     landed, and the night still said `status=ok`. A lost write is never ok. */
  if (flags.some((f) => f.kind === 'write_request_lost')) return { status: 'partial', reason: 'writes_lost' };
  if (overCap) return { status: 'partial', reason: 'time_cap' };
  if (noSubmit) return { status: 'partial', reason: 'no_submit' };
  if (flags.some((f) => String(f.kind).startsWith('discovery_')) || priceRefresh?.status === 'partial') {
    return { status: 'partial', reason: 'degraded_source' };
  }
  return { status: 'ok', reason: null };
}
