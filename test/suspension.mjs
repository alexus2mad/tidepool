import assert from 'node:assert/strict';
import { World, OCEAN, cloneGenome } from '../src/sim.js';

const plain = new World(2, { ...OCEAN });
const mixed = new World(2, { ...OCEAN, suspension: 1 });
assert.equal(plain.fields.silt, null);
assert.equal(plain.fields.serialize().silt, undefined);
assert.equal(plain.rng.getState(), mixed.rng.getState());
const f = mixed.fields;
const initial = f.silt.slice();
assert.ok(initial.every(v => v >= 0 && v <= 1));
const coverage = initial.filter(x => x > 0.5).length / f.waterCells;
assert.ok(coverage > 0.12 && coverage < 0.3);
for (let t = 1; t <= 120; t++) {
  plain.fields.step(t, 1, 1, true);
  mixed.fields.step(t, 1, 1, true);
}
assert.ok(initial.some((v, i) => Math.abs(v - f.silt[i]) > 0.5));
assert.ok(initial.every((v, i) => f.light[i] >= 0.18 || (!v && !f.silt[i])));
for (const key of ['P', 'A', 'D', 'N', 'gained', 'lost']) assert.deepEqual(plain.fields[key], f[key]);
const restored = World.deserialize(JSON.parse(JSON.stringify(mixed.serialize())));
assert.deepEqual(restored.fields.silt, f.silt);
assert.equal(World.deserialize(plain.serialize()).fields.silt, null);

// A shallow gradient on a level bed. Compare two identical observers
// without changing their environment, sensory histories or food.
function look(strength) {
  const w = new World(2, { ...OCEAN, width: 600, height: 400, basin: true, suspension: strength,
    minPop: 0, plumes: 0, pebbles: 0, vents: 0, origin: 'soup', initialPop: 0 }, { empty: true });
  const g = cloneGenome(mixed.firstCell);
  g.diet = 0;
  const c = w.spawnCreature(g, { x: 200, y: 200, angle: 1.1, gen: 1 });
  w.fields.silt?.fill(1);
  for (let i = 0; i < w.fields.A.length; i++) w.fields.A[i] = 1 + i % w.fields.C * 0.5;
  w.step();
  return c.input;
}
const clear = look(0), cloud = look(1);
assert.ok(Math.hypot(clear[0], clear[1]) > 0.0001);
assert.equal(clear[0] / 2, cloud[0]);
assert.equal(clear[1] / 2, cloud[1]);
assert.deepEqual(clear.slice(2), cloud.slice(2));
console.log('Suspension passed. Coverage, drift, ledger, two-channel bearing, saves and clear reference.');
