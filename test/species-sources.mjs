import assert from 'node:assert/strict';
import { critical, paired, summarize } from '../tools/species-sources.mjs';

for (const [df, cutoff] of [[1,12.706205],[2,4.302653],[7,2.364624],[9,2.262157],[79,1.990450]]) {
  assert.ok(Math.abs(critical(df) - cutoff) < 1e-6);
}
assert.throws(() => paired([1, 1], [1]));
assert.throws(() => paired([NaN, 1], [0, 1]));
assert.deepEqual(paired([1, 2], [0, 1]), { delta: 1, low: 1, high: 1, wins: 2 });
function trial(seed, strength, litters) {
  const conditions = ['live', 'individual', 'constant', 'foreign'];
  const data = { seed, start: 30000, warmup: 1800, enrol: 3600, follow: 3000,
    salt: 0x727a2, totals: {}, rows: [], conditions };
  for (const key of conditions) {
    const descendants = key === 'live' ? strength : 1;
    data.totals[key] = { n: litters, litters, descendants: descendants * litters,
      eitherParent: litters, splitCredit: litters, crossArm: 0, food: 0, firstBirth: 0 };
    for (let i = 0; i < litters; i++) data.rows.push({ key, descendants });
  }
  return data;
}
const a = trial(1, 0, 20), b = trial(2, 4, 2);
const r = summarize([a, b, { seed: 3, unavailable: 'Empty arms live' }]);
assert.equal(r.omitted.length, 1);
// Each sea counts once, including a sea where all the treated lines failed.
assert.equal(r.summaries.descendants.means.live, 2);
assert.equal(r.summaries.descendants.contrasts.individual.delta, 1);
assert.equal(r.summaries.trimmed.means.live, 2);
assert.throws(() => summarize([a, a]));
assert.throws(() => summarize([a, { ...b, follow: 200 }]));
console.log('Source summaries passed. Sea-level weights, zero descendants, intervals and missing arms.');
