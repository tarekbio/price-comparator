import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, labelProblems, share } from '../evals/gate.mjs';

const metrics = { price_accuracy: 0.98, false_writes: 0, missed_write_rate: null };

test('the gate passes inside its limits and fails outside them', () => {
  assert.deepEqual(gate(metrics, { price_accuracy: { min: 0.97, why: 'x' }, false_writes: { max: 0 } }), []);
  assert.deepEqual(gate(metrics, { price_accuracy: { min: 0.99 } }), ['price_accuracy 0.98 < 0.99']);
  assert.deepEqual(gate({ false_writes: 1 }, { false_writes: { max: 0 } }), ['false_writes 1 > 0']);
});

test('nothing to measure is a failure, not a perfect score', () => {
  assert.equal(share(0, 0), null);
  assert.deepEqual(gate(metrics, { missed_write_rate: { max: 0.05 } }), ['missed_write_rate has no value']);
  assert.equal(gate({ price_accuracy: NaN }, { price_accuracy: { min: 0 } }).length, 1);
});

test('a threshold that gates nothing is a failure', () => {
  for (const bad of [{}, null, { price_acuracy: { min: 0.9 } }, { price_accuracy: {} }, { price_accuracy: null }, { price_accuracy: { minimum: 0.9 } },
    { price_accuracy: { min: '0.9' } }, { price_accuracy: { min: 97 } }, { price_accuracy: { min: NaN } }, { false_writes: { max: 0.5 } }]) {
    assert.equal(gate(metrics, bad).length, 1, JSON.stringify(bad));
  }
});

test('labels: at least one, and one per listing', () => {
  assert.equal(labelProblems({ pages: [] }).length, 1);
  assert.equal(labelProblems({ pages: [{ file: 'a', listings: [{ title: 'x' }, { title: 'x' }] }] }).length, 1);
  assert.deepEqual(labelProblems({ pages: [{ file: 'a', listings: [{ title: 'x' }] }, { file: 'b', listings: [{ title: 'x' }] }] }), []);
});
