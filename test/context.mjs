import assert from 'node:assert/strict';
import { N_HID, N_IN, IN, OUT, splitCircuit, outputBiasIndex } from '../src/brain.js';
import { firstCellGenome, cloneGenome } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';

const rng = mulberry32(26);
const g = firstCellGenome(rng);
g.w.fill(0);
g.w[IN.food] = 1;
const out = outputBiasIndex(OUT.turn) + 1;
g.w[out] = 1;
g.extra = [{ a: 1, b: 2 }];
const observed = new Set();
for (let i = 0; i < 800; i++) {
  const v = cloneGenome(g);
  splitCircuit(v, rng, false, true);
  assert.equal(v.w[out], 0.5);
  assert.equal(v.w[out + 3], 0.5);
  assert.deepEqual(v.w.slice(N_IN, N_IN * 3), g.w.slice(N_IN, N_IN * 3));
  assert.equal(v.w[N_IN * 3 + IN.bias], 0);
  for (let j = 0; j < N_IN; j++) if (v.w[N_IN * 3 + j] !== g.w[j]) observed.add(j);
}
assert.equal(observed.size, N_IN - 1);
// No spare neuron and no overwrite.
for (let h = 0; h < N_HID; h++) {
  g.w[h * N_IN + IN.food] = 1;
  g.w[out + h] = 1;
}
const crowded = cloneGenome(g);
splitCircuit(crowded, rng, false, true);
assert.deepEqual(crowded.w, g.w);
console.log('Context passed. All senses reachable, no preferred response, protected second-layer sources.');
