// node test/evasion.mjs
import assert from 'node:assert/strict';
import { World, SCENARIOS, mutate } from '../src/sim.js';
import { N_IN, N_HID, transposeInputs } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';
import { evasion, startEncounter } from '../tools/evasion.mjs';

// Nursery founders have no threat wiring. The null must hold within every
// encounter, even when the hunter succeeds in some and fails in others.
const source = new World(3, SCENARIOS.nursery.opts);
const founder = source.creatures[0].genome, rngState = source.rng.getState();
const neutral = evasion(founder, 42, { trials: 4 });
assert.equal(neutral.pairs.length, 4);
assert.ok(neutral.intact.survival < 1, 'the hunter can actually kill');
for (const p of neutral.pairs) assert.deepEqual(p.intact, p.muted);
assert.deepEqual(neutral.delta, { survival: 0, free: 0, separation: 0, turnAway: 0 });

// An ordinary mutation with weights on all four cues. No chosen behaviour.
const donor = mutate(founder, mulberry32(20), 1);
const before = structuredClone(donor);
const options = { trials: 2, ticks: 60, early: 10 };
const result = evasion(donor, 42, options);
assert.deepEqual(evasion(donor, 42, options), result);
const [a, b] = result.pairs;
assert.deepEqual([a.side, b.side], [1, -1]);
assert.equal(a.bearing, -b.bearing);
assert.equal(a.distance, b.distance);

const body = ({ genome, w, wT, ...rest }) => rest;
const w = before.w.map((v, i) => i < N_IN * N_HID && [11, 12, 13, 51].includes(i % N_IN) ? 0 : v);
for (const p of result.pairs) {
  const live = startEncounter(donor, p.seed, p.side);
  const control = startEncounter(donor, p.seed, p.side, true);
  assert.deepEqual(body(live.prey), body(control.prey));
  assert.deepEqual(live.hunter, control.hunter);
  assert.equal(live.world.rng.getState(), control.world.rng.getState());
  assert.deepEqual(live.prey.genome, before);
  assert.deepEqual(control.prey.genome, { ...before, w });
  assert.deepEqual(control.prey.wT, transposeInputs(w));

  // Check the report against actual motion and jaw state in both tanks.
  for (const [arm, { world, prey, hunter }] of [['intact', live], ['muted', control]]) {
    const start = world.tick;
    world.step();
    assert.equal(prey.seeThreat, hunter);
    assert.equal(Math.sign(prey.input[11]), p.side);
    assert.ok(prey.input[13] > 0 && prey.input[51] > 0);
    assert.equal(p[arm].turnAway, -p.side * prey.angle);
    while (world.tick < start + options.early) world.step();
    assert.equal(p[arm].separation, Math.hypot(prey.x - hunter.x, prey.y - hunter.y));
    while (world.tick < start + options.ticks) world.step();
    assert.equal(p[arm].survival, Number(prey.alive));
    assert.equal(p[arm].free, Number(prey.alive && !prey.heldBy));
  }
}
for (const key of ['survival', 'free', 'separation', 'turnAway']) {
  for (const arm of ['intact', 'muted']) {
    assert.ok(Number.isFinite(result[arm][key]));
    assert.equal(result[arm][key], (a[arm][key] + b[arm][key]) / 2);
  }
  assert.equal(result.delta[key], result.intact[key] - result.muted[key]);
}
assert.notEqual(result.delta.turnAway, 0);
assert.notEqual(result.delta.separation, 0);
assert.deepEqual(donor, before);
assert.equal(source.rng.getState(), rngState);
assert.throws(() => evasion(donor, 42, { trials: 0 }), RangeError);
assert.throws(() => evasion({ ...donor, gift: 1 }, 42), /gift/);
console.log('Evasion checks passed. Matched starts, selective muting, neutral null and measured outcomes.');
