import assert from 'node:assert/strict';
import { World, OCEAN, firstCellGenome, cloneGenome, mutate, crossover, genomeToDNA, dnaToGenome } from '../src/sim.js';
import { IN, OUT } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';
import { learningTank, reversal } from '../tools/plasticity.mjs';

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

function decide(learn, explore, credit) {
  const w = learningTank();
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

// An isolated positive control has one detector for a signed signal and
// no inherited steering. A constant bias cannot solve both cue polarities.
const blank = cloneGenome(g);
blank.w.fill(0);
blank.w[IN.food] = 2;
const test = { credit: 10, bearing: 0.4, repeats: 6 };
const tank = learningTank();
const result = reversal(tank, blank, 3, test);
for (const phase of ['acquire', 'reverse']) {
  assert.ok(result.active[phase] > 0.01);
  assert.ok(result.active[phase] > result.yoked[phase]);
  assert.equal(result.frozen[phase], 0);
}
assert.deepEqual(reversal(tank, blank, 3, test), result);
blank.w[IN.food] = 0;
const blind = reversal(tank, blank, 3, test);
assert.equal(blind.active.acquire, 0);
assert.equal(blind.active.reverse, 0);
console.log('Plasticity passed. Separate traits, matched controls, cue reversal, blind null and saves.');
