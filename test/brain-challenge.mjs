import assert from 'node:assert/strict';
import { firstCellGenome, encodeGenome } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { growUnit } from '../src/circuits.js';
import { conflict, challenge } from '../tools/brain-challenge.mjs';

const rng = mulberry32(28), g = firstCellGenome(rng);
for (const side of [1, -1]) {
  const full = conflict(g, 18, side);
  const gap = conflict(g, 18, side, { gap: true });
  assert.equal(Math.sign(full.foodSide), side);
  assert.equal(Math.sign(full.threatSide), side);
  assert.ok(gap.masked && !full.masked);
  assert.deepEqual(full.steering.slice(0, 6), gap.steering.slice(0, 6));
  assert.deepEqual(gap, conflict(g, 18, side, { gap: true, mute: true }));
}
growUnit(g, rng, 'both');
Object.assign(g.extra[0], { a: 0, b: 1, bias: 0.5, out: 0, weight: 0.6 });
const source = structuredClone(g);
const a = conflict(g, 20, 1), b = conflict(g, 20, 1, { mute: true });
const c = conflict(g, 20, 1, { mute: true, effect: 'slow' });
assert.equal(a.bearing, b.bearing);
assert.equal(a.distance, b.distance);
assert.notDeepEqual(a.steering, b.steering);
assert.notDeepEqual(a.steering, c.steering);
assert.deepEqual(g, source);
const slot = g.extra[0].slot;
assert.deepEqual(b, conflict(g, 20, 1, { mute: true, effect: 'unit', slot }));
assert.throws(() => conflict(g, 20, 1, { mute: true, effect: 'unit' }), RangeError);
growUnit(g, rng, 'depth');
const spare = g.extra.find(u => u.slot !== slot);
spare.weight = 0;
// A second silent unit still costs energy, so match the unit count.
assert.deepEqual(conflict(g, 20, 1), conflict(g, 20, 1, { mute: true, effect: 'unit', slot: spare.slot }));
const readout = challenge({ seed: 18, creatures: [{ id: 4, species: 9, gen: 2, age: 151, g: encodeGenome(g) }] }, 1, 'unit');
assert.equal(readout.donors, 1);
assert.equal(readout.rows.length, 8);
assert.ok(readout.rows.every(r => r.changed === (r.slot === slot)));
console.log('Conflicting cues passed. Matched approaches, brief occlusion, null and active interventions.');
