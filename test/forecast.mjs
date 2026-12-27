import assert from 'node:assert/strict';
import { crossValidate, withinAnimal, windows } from '../tools/forecast.mjs';
import { World, OCEAN } from '../src/sim.js';

const rows = Array.from({ length: 160 }, (_, i) => ({
  fold: i % 4,
  y: [i, 2 * i + 20, 160 - i],
  useful: [i / 160, i / 80, 1],
  null: [0, 0, 0],
}));
for (const x of crossValidate(rows, 'useful')) assert.ok(x > 0.999);
assert.deepEqual(crossValidate(rows, 'null'), [0, 0, 0]);
assert.deepEqual(crossValidate([], 'null'), [null, null, null]);
const individuals = rows.map(row => ({ ...row, id: row.fold, prior: row.null,
  input: row.useful, hidden: [row.useful[0] * (row.fold % 2 ? -1 : 1)] }));
const scores = withinAnimal(individuals, 0.00001);
assert.equal(scores.n, 4);
assert.ok(scores.hidden.every(s => s > 0.99));
assert.deepEqual(scores.prior, [0, 0, 0]);
assert.ok(crossValidate(individuals, 'hidden').every(s => s < 0));

// Future payments are observed after the feature vector. Consecutive
// records use disjoint intervals even when sampled at a common boundary.
const fish = { id: 42, age: 160, gen: 3, genome: { diet: 0.05 },
  intake: 0, input: new Float32Array(1), hid: new Float32Array(16), cap: 100, pain: 0 };
const w = { seed: 1, tick: 0, creatures: [fish],
  decide() { fish.hid[0] = this.tick; },
  step() {
    this.tick++;
    if (this.tick % 2) return;
    fish.gain = this.tick;
    fish.input[0] = this.tick;
    this.decide(fish, 2);
  } };
const records = windows(w, 50);
assert.equal(records.length, 2);
assert.deepEqual(records.map(r => [r.t, r.input[0], r.hidden[0]]), [[2, 2, 2], [26, 26, 26]]);
assert.ok(Math.abs(records[0].y[0] - 15 / 6) < 1e-7);
assert.ok(Math.abs(records[0].y[1] - 21 / 6) < 1e-7);
assert.ok(Math.abs(records[1].y[0] - 39 / 6) < 1e-7);

const a = new World(55, OCEAN), b = new World(55, OCEAN);
a.creatures[0].gen = b.creatures[0].gen = 2;
a.creatures[0].age = b.creatures[0].age = 205;
windows(a, 60);
for (let t = 0; t < 60; t++) b.step();
assert.deepEqual(a.serialize(), b.serialize());
console.log('Forecast passed. Out-of-sample fits, controls, time alignment and no feedback to the sea.');
