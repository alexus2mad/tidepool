// Quick checks of the two-line competition: a fair start, true breeding, full
// books. It says nothing about who wins. Usage: node test/invasion.mjs
import assert from 'node:assert/strict';
import { World, SCENARIOS } from '../src/sim.js';
import { IN, N_HID, N_IN } from '../src/brain.js';
import { FOUNDERS, PAIRS, findDonor, startArm, runArm, invade } from '../tools/invasion.mjs';

const before = JSON.stringify(SCENARIOS.nursery.opts);
const donor = findDonor({ blind: 200 });
assert.ok(donor.info.align > 0.3 && donor.info.of === 200 && donor.hunter.diet > 0.3);
assert.deepEqual(findDonor({ blind: 200 }).genome, donor.genome);

// (a blind mutant must follow the nursery's own rules: one rewired sense, few other changes)
const gap = Math.min(...new World(3, SCENARIOS.nursery.opts).living.map((s) => s.rep.w.filter((v, i) => v !== donor.genome.w[i]).length));
assert.ok(gap >= 1 && gap < 60, `${gap} weights changed`);

// --- the start: same animals in the same places, only the lines swapped
const [a, b] = [false, true].map((swap) => startArm(donor, { seed: 5, swap }));
const body = (c) => [c.id, c.x, c.y, c.angle, c.energy, c.size, c.lifespan, c.species, c.phase];
assert.deepEqual(a.w.creatures.map(body), b.w.creatures.map(body));
assert.equal(a.w.rng.getState(), b.w.rng.getState());
assert.equal(a.w.creatures.length, FOUNDERS + 3);
assert.equal(a.line.size, FOUNDERS);
assert.equal([...a.line.values()].filter((l) => l === 0).length, FOUNDERS / 2);
for (const [id, l] of a.line) assert.equal(b.line.get(id), 1 - l);
const kin = new Set([24, 25, 26, 27]);
assert.deepEqual([IN.kin + 1, IN.kinHead], [24, 26]);
const offsets = new Set();
for (const c of a.w.creatures.slice(0, FOUNDERS)) {
  assert.equal(c.species, a.w.creatures[0].species);
  const { w, ...rest } = c.genome, { w: w0, ...rest0 } = donor.genome;
  assert.deepEqual({ ...rest, sexual: 0 }, { ...rest0, sexual: 0 });
  const changed = w.some((v, i) => v !== w0[i]);
  assert.equal(changed, a.line.get(c.id) === 1);
  assert.ok(w.every((v, i) => v === w0[i] || (i < N_IN * N_HID && kin.has(i % N_IN))), 'only kin directions differ');
  if (changed) offsets.add(w.join());
}
assert.equal(offsets.size, FOUNDERS / 2, 'each rotated founder has its own offset');

// --- the other pairs: the same start, and blank means only that kin directions weigh nothing
for (const pair of PAIRS.slice(1)) {
  const p = startArm(donor, { seed: 5, pair });
  assert.deepEqual(p.w.creatures.map(body), a.w.creatures.map(body));
  assert.equal(p.w.rng.getState(), a.w.rng.getState());
  p.w.creatures.slice(0, FOUNDERS).forEach((c, k) => {
    const l = p.line.get(c.id);
    assert.equal(l, a.line.get(c.id));
    if (l === 1) assert.ok(c.genome.w.every((v, i) => v === (i < N_IN * N_HID && kin.has(i % N_IN) ? 0 : donor.genome.w[i])));
    else if (pair === 'responsive-blank') assert.deepEqual(c.genome.w, donor.genome.w);
    else assert.deepEqual(c.genome.w, b.w.creatures[k].genome.w, 'the same animal has the same offset in every pair');
  });
  const r = invade(donor, { seed: 5, ticks: 20, pair });
  assert.equal(r.pair, pair);
  for (const arm of r.arms) assert.ok(pair.split('-').every((name) => arm[name].alive > 0));
}
assert.equal(invade(donor, { seed: 5, ticks: 1 }).pair, PAIRS[0]);
assert.throws(() => startArm(donor, { seed: 5, pair: 'blank-blank' }), /Unknown pair/);

// --- breeding: a rotated brood is its parent's copy, in line and in species
const parent = a.w.creatures.find((c) => a.line.get(c.id) === 1);
parent.energy = parent.cap;
a.w.reproduce(parent);
const brood = a.w.creatures.filter((c) => c.parentId === parent.id);
assert.equal(brood.length, SCENARIOS.nursery.opts.brood);
for (const c of brood) {
  assert.deepEqual(c.genome, parent.genome);
  assert.equal(c.species, parent.species);
}

// --- the books: a short run, twice the same, every birth and death in its line
const run = { seed: 5, ticks: 120 }, result = invade(donor, run);
assert.deepEqual(invade(donor, run), result);
const grown = [false, true].map((local) => runArm(donor, { seed: 5, ticks: 600, local }));
for (const arm of grown) assert.ok(arm.responsive.births > 0 && arm.rotated.births > 0 && arm.responsive.births % 4 === 0);
assert.ok(grown[1].patchiness > 2 * grown[0].patchiness, 'local inlets leave the plankton uneven');
for (const arm of [...result.arms, ...grown]) {
  for (const l of [arm.responsive, arm.rotated]) assert.equal(FOUNDERS / 2 + l.births - l.eaten - l.starved - l.other, l.alive);
  assert.ok(arm.share > 0 && arm.share < 1);
}
const calm = runArm(donor, { seed: 5, ticks: 60, hunters: false });
assert.equal(calm.hunters, 0);
assert.equal(calm.responsive.eaten + calm.rotated.eaten, 0);
assert.equal(JSON.stringify(SCENARIOS.nursery.opts), before);
console.log('Invasion checks passed. Matched starts, true breeding, complete books.');
