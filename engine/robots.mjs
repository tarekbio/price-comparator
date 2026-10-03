/**
 * robots.txt, group-aware and longest-match — lifted out of discover.mjs on
 * 2026-10-03 (lane new-sellers) so that stage 6 (refresh-prices.mjs) checks the same
 * rules before it reads a product page. discover.mjs is a script that runs on import,
 * so it cannot be the shared module.
 */
/**
 * robots.txt as `[{ agents, rules }]`. Consecutive `User-agent` lines share one
 * rule set, which is the part a naive parser gets wrong and the reason a host that
 * blocks `ClaudeBot` with `Disallow: /` looks, to a substring test, like a host
 * that blocks everyone.
 */
export function robotsGroups(txt) {
  const groups = [];
  let agents = [];
  let rules = [];
  for (const rawLine of (txt || '').split('\n')) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === 'user-agent') {
      if (rules.length) {
        groups.push({ agents, rules });
        agents = [];
        rules = [];
      }
      agents.push(value.toLowerCase());
    } else if (['allow', 'disallow', 'crawl-delay'].includes(key) && agents.length) {
      rules.push([key, value]);
    }
  }
  if (agents.length) groups.push({ agents, rules });
  return groups;
}

/** Does a robots pattern (with `*` and `$`) match this path? */
function robotsMatch(pattern, urlPath) {
  if (pattern === '') return false;
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const rx = new RegExp(
    '^' +
      body
        .split('*')
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      (anchored ? '$' : ''),
  );
  return rx.test(urlPath);
}

/**
 * The verdict for one path under the `*` group: longest matching rule wins, and
 * `Allow` wins a tie, which is the standard and also the charitable reading.
 *
 * `namedAgentBlock` is reported SEPARATELY rather than folded into `allowed`. Shop E
 * Mart blocks `ClaudeBot`, `GPTBot`, `CCBot`, `Bytespider` and `Google-Extended`
 * with `Disallow: /` while allowing `*`. We are none of those agents and we fetch
 * as a browser, as every existing tool in this repository does — and the seller is
 * one we send outbound clicks to. But that is the owner's call and not a script's,
 * so the fact travels into the run JSON instead of being silently resolved.
 */
export function robotsVerdict(txt, urlPath) {
  const groups = robotsGroups(txt);
  const star = groups.find((g) => g.agents.includes('*'));
  const named = groups.filter(
    (g) =>
      !g.agents.includes('*') &&
      g.agents.some((a) => /claudebot|gptbot|ccbot|bytespider|google-extended|anthropic|ai/.test(a)) &&
      g.rules.some(([k, v]) => k === 'disallow' && (v === '/' || v === '')) &&
      g.rules.some(([k, v]) => k === 'disallow' && v === '/'),
  );
  let allowed = true;
  let bestLen = -1;
  let crawlDelay = null;
  for (const [key, value] of star ? star.rules : []) {
    if (key === 'crawl-delay') {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) crawlDelay = n;
      continue;
    }
    if (!robotsMatch(value, urlPath)) continue;
    const len = value.length;
    if (len > bestLen || (len === bestLen && key === 'allow')) {
      bestLen = len;
      allowed = key === 'allow';
    }
  }
  return {
    allowed,
    crawlDelay,
    hasStarGroup: Boolean(star),
    namedAgentBlock: named.flatMap((g) => g.agents),
  };
}

