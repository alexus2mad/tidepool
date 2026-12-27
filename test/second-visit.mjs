import assert from 'node:assert/strict';
import { firstCellGenome, cloneGenome } from '../src/sim.js';
import { visit, lessons } from '../tools/second-visit.mjs';
import { mulberry32 } from '../src/rng.js';

const g = firstCellGenome(mulberry32(250));
g.learn = 0.2;
g.explore = 0.18;
const original = cloneGenome(g);
const a = { seed: 15, angle: 0.3, side: 1, bearing: 0.82, radius: 48 };
const opts = { visits: 2, credit: 30, learningCap: 0.05, centered: true, contactOnly: true };
const practice = visit(g, a, false, opts);
assert.ok(practice.shift > 0 && practice.food > 0);
assert.equal(practice.pain, 0);
assert.ok(visit(g, a, true, opts).pain > 0);
assert.deepEqual(g.w, original.w);
const saved = practice.weights.slice();
const test = visit(g, a, false, opts, saved, null, true);
assert.equal(test.decisions.length, 0);
assert.deepEqual(test.weights, saved);
assert.deepEqual(test, visit(g, a, false, opts, saved, null, true));
assert.throws(() => lessons(g, 2, { visits: 3 }));
const no = lessons(g, 2, { ...opts, credit: 0 });
for (const k of ['clean', 'toxic']) {
  assert.deepEqual(no[k].active, no[k].yoked);
  assert.deepEqual(no[k].active, no[k].frozen);
  assert.equal(no[k].active.shift, 0);
}
assert.equal(no.clean.active.pain, 0);
assert.ok(no.toxic.active.pain > 0);
assert.deepEqual(g.w, original.w);
console.log('Second visit passed. Physical lessons, opposite outcomes, held-out starts, frozen weights and hard null.');
