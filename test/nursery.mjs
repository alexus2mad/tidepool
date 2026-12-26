// End-to-end from neutral founders to an isolated, replayable family trial.
import assert from 'node:assert/strict';
import { World, SCENARIOS, cloneGenome, mutate } from '../src/sim.js';
import { SimHost, saveSlot } from '../src/host.js';
import { IN, N_HID, N_IN, N_OUT, branchSense, outputBiasIndex, splitCircuit, think } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';
import { probe } from '../src/probe.js';
import { Trial, TRIAL_TICKS, COPIES, candidates, rotateKin, muteCue, trialSeed } from '../src/trial.js';

assert.equal(saveSlot(), 'sea2');
assert.equal(saveSlot('open'), 'sea2');
assert.equal(new Set(['open', 'nursery', 'estuary'].map(saveSlot)).size, 3);

const options = SCENARIOS.nursery.opts;
const w = new World(3, options);
assert.equal(w.stats.spawns, 131);
assert.equal(w.creatures.filter(c => c.genome.diet <= 0.3).length, 128);
assert.equal(candidates(w).length, 0);
for (const sp of w.living) {
  const p = probe(sp.rep);
  assert.ok(p.forage > 0.5 && p.align === 0 && p.flee === 0 && p.school === 0);
  assert.equal(sp.rep.gift, 0);
}
const ancestor = w.living[0].rep;
const rng = mulberry32(10);
assert.deepEqual(mutate(ancestor, rng, 0, { branching: 1, splitCircuit: 1 }).w, ancestor.w);
const signs = new Set(), targets = new Set();
for (let t = 0; t < 128; t++) {
  const weights = new Float32Array(ancestor.w.length);
  weights[IN.food] = 1;
  weights[IN.food + 1] = 2;
  branchSense(weights, rng);
  const i = weights.findIndex((v, k) => k > IN.food + 1 && v !== 0);
  assert.ok(i > 1 && i < N_IN);
  assert.equal(weights[i + 1], 2 * weights[i]);
  assert.equal(weights[IN.food], 1);
  targets.add(i);
  signs.add(Math.sign(weights[i]));
}
assert.equal(signs.size, 2);
assert.equal(targets.size, 16);

// Split a lone active unit. A new cue may change the output, but if
// silent, the two copies must reproduce the original leaky response.
const single = cloneGenome(ancestor);
single.w.fill(0);
single.w[IN.bias] = 0.6;
single.w[outputBiasIndex(0) + 1] = 2;
single.leak[0] = 0.45;
const split = cloneGenome(single);
splitCircuit(split, rng);
const extra = split.w.subarray(N_IN, 2 * N_IN).findIndex((v, i) => v && i !== IN.bias);
assert.ok(extra >= 0);
const response = (g, strength) => {
  const input = new Float32Array(N_IN), hid = new Float32Array(N_HID), out = new Float32Array(N_OUT);
  input[IN.bias] = 1;
  input[extra] = strength;
  for (let i = 0; i < 6; i++) think(g.w, input, hid, out, g.leak);
  return out[0];
};
assert.equal(response(single, 0), response(split, 0));
assert.notEqual(response(single, 1), response(split, 1));

const nursery = new World(1, options);
const parent = nursery.creatures[0], energy = parent.energy;
nursery.reproduce(parent);
const siblings = nursery.creatures.slice(-4);
assert.equal(new Set(siblings.map(c => c.angle)).size, 4);
for (const c of siblings) {
  assert.equal(c.parentId, parent.id);
  assert.deepEqual(c.genome.w, siblings[0].genome.w);
}
assert.ok(Math.abs(siblings.reduce((s, c) => s + c.energy, 0) - (energy - parent.energy) * 0.8) < 1e-5);
const f = nursery.fields;
const balance = () => f.totals().all + f.lost - f.gained;
const before = balance();
for (const inlet of [0, 8]) {
  f.mixPlankton(inlet);
  assert.ok(Math.abs(balance() - before) < 1e-6);
  f.mixLocal(inlet);
  assert.ok(Math.abs(balance() - before) < 1e-6);
}
const estuary = new World(3, SCENARIOS.estuary.opts);
assert.deepEqual(estuary.living.slice(0, 4).map(s => s.rep.mouth), [0.1, 0.1, 0.5, 0.9]);
for (const [eighth, level] of [[1, 1.4], [3, 0.6], [5, 1.4], [7, 0.6]]) {
  estuary.tick = estuary.opts.dayLength * eighth / 8;
  assert.ok(Math.abs(estuary.tide() - level) < 1e-9);
}
const bed = estuary.fields;
bed.P.fill(0);
const source = bed.water.findIndex((v, k) => v && bed.water[k + 1] && bed.water[k + 2]);
assert.ok(source >= 0);
bed.P[source] = 4;
bed.mixLocal(0);
assert.ok(bed.P[source + 1] > 0 && bed.P[source + 2] === 0);
const shore = { P: Float32Array.of(0, 0, 4, 0, 0, 0), C: 3, water: Uint8Array.of(1, 1, 1, 1, 1, 0), lost: 0, gained: 0 };
bed.mixLocal.call(shore, 0);
assert.ok(shore.P[1] > 0 && shore.P[3] === 0 && shore.P[5] === 0);
assert.ok(bed.P.every((p, i) => p === 0 || bed.water[i]));
const reloaded = World.deserialize(estuary.serialize());
assert.equal(reloaded.tide(), estuary.tide());
assert.ok(reloaded.fields.P.every((p, i) => Math.abs(p - bed.P[i]) <= 0.5 / 256)); // 16-bit field saves
const saved = nursery.serialize();
const restored = World.deserialize(saved);
assert.equal(restored.opts.origin, 'nursery');
assert.equal(restored.opts.branching, options.branching);
assert.equal(restored.creatures.length, nursery.creatures.length);

let message;
const host = new SimHost(m => { message = m; }, { schedule() {} });
host.world = w;
host.afterWorldChange();
for (let i = 0; i < 1500; i++) host.step();
assert.equal(host.schools.k, 150);
assert.equal(host.schools.report().gaps, 0);
const best = candidates(w)[0];
assert.ok(best && probe(best.genome).align > 0.3, 'seed 3 produced a turn response to kin movement');
const signature = JSON.stringify(w.serialize());
await host.handle({ type: 'trial' });
assert.equal(message.type, 'trial');
assert.equal(message.kin.id, best.id);
const g = structuredClone(message.kin.genome), rotated = cloneGenome(g);
rotateKin(rotated.w, 0.78);
for (let h = 0; h < N_HID; h++) {
  for (const col of [IN.kin + 1, IN.kinHead]) {
    const k = h * N_IN + col;
    const strength = (weights) => Math.hypot(weights[k], weights[k + 1]);
    assert.ok(Math.abs(strength(g.w) - strength(rotated.w)) < 1e-6);
  }
}
const seed = trialSeed(w.seed, 0);
for (const [cue, cols] of [['heading', [26, 27]], ['bearing', [24, 25]], ['threat', [11, 12]], ['kin', [24, 25, 26, 27]]]) {
  const matrix = new Float32Array(g.w.length).fill(1);
  muteCue(matrix, cue);
  assert.ok(matrix.every((v, i) => v === (i < N_IN * N_HID && cols.includes(i % N_IN) ? 0 : 1)));
}
const calm = new Trial(g, seed, { hunters: 0, confusion: false, drafting: false });
assert.equal(calm.world.creatures.length, COPIES);
assert.equal(calm.world.opts.confusion, false);
assert.equal(calm.world.opts.drafting, false);
const normal = new Trial(g, seed), offset = new Trial(g, seed, { rotate: true }), repeat = new Trial(g, seed);
const initial = (trial) => trial.world.creatures.map(c => [c.x, c.y, c.angle, c.size, c.energy]);
assert.deepEqual(initial(normal), initial(offset));
assert.equal(normal.world.rng.getState(), offset.world.rng.getState());
assert.equal(normal.prey.length, COPIES);
for (const trial of [normal, offset, repeat]) {
  for (let i = 0; i <= TRIAL_TICKS; i++) trial.step();
  assert.equal(trial.elapsed, TRIAL_TICKS);
  assert.equal(trial.world.stats.births, 0);
}
assert.deepEqual(normal.result(), repeat.result());
assert.ok(normal.result().schooling > offset.result().schooling);
for (const i of [1, 2]) {
  const compare = (mute) => {
    const trial = new Trial(g, trialSeed(w.seed, i), { mute, hunters: 0 });
    for (let t = 0; t < TRIAL_TICKS; t++) trial.step();
    return trial.result().schooling;
  };
  assert.ok(compare(null) > compare('heading'));
}
assert.equal(JSON.stringify(w.serialize()), signature);
host.world = new World(1, { basin: true, width: 900, height: 600 });
host.afterWorldChange();
assert.equal(host.schools, null);
console.log('Nursery checks passed. Matched positions, independent trials, unchanged donor sea.');
