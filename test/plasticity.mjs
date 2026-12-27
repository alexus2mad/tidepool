import assert from 'node:assert/strict';
import { World, OCEAN, firstCellGenome, cloneGenome, mutate, crossover, genomeToDNA, dnaToGenome } from '../src/sim.js';
import { IN, OUT, N_HID, N_IN, outputBiasIndex } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';
import { learningTank, reversal, decoder } from '../tools/plasticity.mjs';

const seed = 41, rng = mulberry32(seed);
const g = firstCellGenome(rng);
g.learn = 0.18;
g.explore = 0.30;
const copy = cloneGenome(g);
assert.equal(copy.explore, g.explore);
const mutation = mutate(g, mulberry32(71), 1, { ...OCEAN, exploration: 0.15 });
assert.ok(mutation.explore >= 0 && mutation.explore <= 1);
const partner = { ...copy, explore: 0.7 };
const inherited = new Set(Array.from({ length: 40 }, () => crossover(g, partner, rng).explore));
assert.deepEqual(inherited, new Set([g.explore, partner.explore]));
assert.equal(dnaToGenome(genomeToDNA(g)).genome.explore, g.explore);
const old = { ...copy, explore: undefined };
assert.equal(dnaToGenome(genomeToDNA(old)).genome.explore, undefined);

function decide(learn, explore, credit, opts = {}) {
  const w = learningTank();
  Object.assign(w.opts, opts);
  const c = w.spawnCreature({ ...cloneGenome(g), learn, explore });
  c.input[IN.bias] = 1;
  w.opts.credit = credit;
  w.rng = mulberry32(56);
  w.decide(c, 2);
  const first = c.out.slice();
  const trace = c.trace.slice();
  c.gain = c.cap * 0.01;
  w.decide(c, 2);
  return { first, trace, shift: w.learnedShift(c), w, c };
}
const a = decide(0.1, 0.3, 1);
const b = decide(0.2, 0.3, 1);
const d = decide(0.1, 0.15, 1);
const frozen = decide(0.1, 0.3, 0);
assert.deepEqual(a.first, b.first);
assert.deepEqual(a.trace, b.trace);
assert.deepEqual(a.first, frozen.first);
assert.equal(frozen.shift, 0);
assert.notEqual(a.first[OUT.turn], d.first[OUT.turn]);
assert.ok(Math.abs(b.shift / a.shift - 2) < 0.001);
assert.ok(Math.abs(a.shift / d.shift - 2) < 0.001);
assert.equal(decide(0.1, 0, 1).shift, 0);
assert.deepEqual(a.c.genome.w, g.w);
const saved = World.deserialize(JSON.parse(JSON.stringify(a.w.serialize()))).creatures[0];
assert.equal(saved.genome.explore, g.explore);
assert.deepEqual(saved.trace, a.c.trace);

const centered = decide(0.1, 0.3, 1, { centered: true });
assert.deepEqual(a.first, centered.first);
assert.ok(centered.shift > 0 && centered.shift < a.shift);
const limited = decide(0.9, 0.4, 1000, { centered: true, learningCap: 0.05 });
for (const o of [OUT.turn, OUT.thrust, OUT.sprint, OUT.bite]) {
  const i = outputBiasIndex(o), base = g.w.slice(i, i + N_HID + 1);
  const diff = base.map((v, j) => limited.c.w[i + j] - v);
  assert.ok(Math.hypot(...diff) <= 0.05 * Math.max(1, Math.hypot(...base)) + 1e-6);
}
assert.deepEqual(World.deserialize(JSON.parse(JSON.stringify(limited.w.serialize()))).creatures[0].trace, limited.c.trace);
const sticky = decide(0.1, 0.3, 10, { centered: true, persistence: 0.8, efference: 0.12, learningCap: 0.05 });
assert.deepEqual(sticky.first, centered.first);
assert.equal(sticky.trace.length, centered.trace.length + 8);
assert.deepEqual(World.deserialize(JSON.parse(JSON.stringify(sticky.w.serialize()))).creatures[0].trace, sticky.c.trace);
assert.equal(sticky.w.rng.getState(), centered.w.rng.getState());
assert.equal(decide(0.1, 0.3, 0, { centered: true, persistence: 0.8, efference: 0.12 }).shift, 0);

// An isolated positive control has one detector for a signed signal and
// no inherited steering. A constant bias cannot solve both cue polarities.
const blank = cloneGenome(g);
blank.w.fill(0);
blank.w[IN.food] = 2;
const test = { credit: 10, bearing: 0.4, repeats: 6 };
const tank = learningTank();
const result = reversal(tank, blank, 3, test);
const bounded = reversal(tank, blank, 3, { ...test, centered: true, learningCap: 0.1 });
for (const phase of ['acquire', 'reverse']) {
  assert.ok(bounded.active[phase] > bounded.yoked[phase]);
  assert.ok(result.active[phase] > 0.01);
  assert.ok(result.active[phase] > result.yoked[phase]);
  assert.equal(result.frozen[phase], 0);
}
assert.deepEqual(reversal(tank, blank, 3, test), result);
blank.w[IN.food] = 0;
const blind = reversal(tank, blank, 3, test);
assert.equal(blind.active.acquire, 0);
assert.equal(blind.active.reverse, 0);
// Delayed all-or-nothing receipts are noisy. Average many independent
// repeats and compare with a yoked copy of this same control brain.
const fork = { ...test, repeats: 48, interaction: true, delay: 3, span: 6, pulses: true,
  testBearing: 0.32, testRange: 0.16, centered: true, learningCap: 0.1 };
blank.w[IN.food] = 2;
assert.ok(Math.abs(decoder(tank, blank, fork)) < 1e-10);
assert.equal(reversal(tank, blank, 6, fork).active.acquire, 0);
assert.throws(() => reversal(tank, blank, 6, { ...fork, delay: 0 }));
// Four independent coincidence detectors, each sensitive to one quadrant.
for (let i = 0; i < 4; i++) {
  const row = i * N_IN, sign = i & 2 ? 1 : -1;
  blank.w[row + IN.food] = (i & 1 ? 1 : -1) * 5;
  blank.w[row + IN.smell] = sign * 10;
  blank.w[row + IN.bias] = -2 - sign * 3;
}
assert.ok(decoder(tank, blank, fork) > 0.8);
const mixed = reversal(tank, blank, 6, fork);
for (const phase of ['acquire', 'reverse']) {
  assert.ok(mixed.active[phase] > mixed.yoked[phase]);
  assert.ok(mixed.active[phase] > 0.005);
  assert.equal(mixed.frozen[phase], 0);
}
console.log('Plasticity passed. Separate traits, bounds, delayed cue reversal, positive and blind controls, saves.');
