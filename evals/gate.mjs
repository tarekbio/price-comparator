/* The eval gate. It fails closed: a metric without a value, an unknown threshold or a limit that
 * makes no sense is a failure, never a pass. */

/** A share of 0 to 1, or null when there is nothing to divide by. */
export const share = (n, d) => (d === 0 ? null : n / d);

const round = (v) => Number(v.toFixed(4));

/** Counts are whole numbers. Everything else a threshold may name is a share. */
export const COUNTS = ['false_writes', 'unlabelled_listings'];

export function gate(metrics, thresholds) {
  const failures = [];
  const rules = Object.entries(thresholds ?? {});
  if (!rules.length) failures.push('there are no thresholds');
  for (const [name, rule] of rules) {
    if (!(name in metrics)) {
      failures.push(`unknown threshold ${name}`);
      continue;
    }
    const limits = ['min', 'max'].filter((k) => k in Object(rule)).map((k) => rule[k]);
    const extra = Object.keys(Object(rule)).filter((k) => !['min', 'max', 'why'].includes(k));
    const usable = (x) => Number.isFinite(x) && x >= 0 && (COUNTS.includes(name) ? Number.isInteger(x) : x <= 1);
    if (!limits.length || extra.length || !limits.every(usable)) {
      failures.push(`threshold ${name} has no usable min or max`);
      continue;
    }
    const v = metrics[name];
    if (!Number.isFinite(v)) failures.push(`${name} has no value`);
    else if ('min' in rule && v < rule.min) failures.push(`${name} ${round(v)} < ${rule.min}`);
    else if ('max' in rule && v > rule.max) failures.push(`${name} ${round(v)} > ${rule.max}`);
  }
  return failures;
}

/** What makes a set of labels unusable: none at all, or two labels for the same listing. */
export function labelProblems(golden) {
  const keys = (golden.pages || []).flatMap((p) => p.listings.map((l) => `${p.file} · ${l.title}`));
  if (!keys.length) return ['there are no labelled listings'];
  return keys.filter((k, i) => keys.indexOf(k) !== i).map((k) => `labelled twice: ${k}`);
}
