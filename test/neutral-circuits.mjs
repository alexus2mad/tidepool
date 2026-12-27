import assert from 'node:assert/strict';
import { World, SCENARIOS } from '../src/sim.js';
import { inherit, record, replay, summarize } from '../tools/neutral-circuits.mjs';

const fixed = n => () => n;
assert.equal(inherit(15, null, 1, 1, fixed(0.75)), 15);
assert.equal(inherit(15, null, 1, 0, fixed(0)), 0);
assert.equal(inherit(15, 0, 0, 0, fixed(0.999)), 0);
assert.equal(inherit(5, 10, 0, 0, fixed(0.5)), 13);
assert.equal(inherit(9, null, 1, 1, fixed(0.8)), 11); // vacant slot wraps
assert.equal(inherit(0, null, 1, 0.025, fixed(0.01)), 1);
const tree = { rows: [{ observations: 2 }, { observations: 5, rate: 1, a: 0, b: null },
  { observations: 1, rate: 0, a: 1, b: null }, { observations: 0, rate: 1, a: 1, b: 2 }],
  observed: { n: 8 }, rate: 0.5, seed: 99 };
const counter = replay(tree, 512);
assert.equal(counter.ancestors, 2);
assert.ok(counter.results.every(([a, b]) => (a === 0 || a === 6) && a === b));
const n = counter.results.filter(([a]) => a > 0).length;
assert.ok(n > 190 && n < 320);
assert.deepEqual(counter, replay(tree, 512));

const opts = { ...SCENARIOS.learning.opts, originCells: 12 };
const a = new World(23, opts), b = new World(23, opts);
const trial = record(a, 800, 100, 400);
for (let t = 0; t < 800; t++) b.step();
assert.equal(trial.surveys.length, 8);
assert.ok(trial.rows.length > 1);
assert.equal(trial.observed.n, trial.rows.reduce((sum, r) => sum + r.observations, 0));
assert.deepEqual(a.serialize(), b.serialize());
assert.equal(Object.hasOwn(a, 'reproduce'), false);
assert.ok(replay(trial, 64).results.every(([c, u]) => c <= u && c <= trial.observed.n));
const restarted = new World(13, SCENARIOS.learning.opts);
restarted.archive = [{ genome: restarted.firstCell, species: restarted.creatures[0].species, score: 1 }];
restarted.step = () => restarted.rekindle();
assert.throws(() => record(restarted, 1), /restart/);
assert.equal(Object.hasOwn(restarted, 'reproduce'), false);
const small = { seed: 7, observed: { n: 2, carriers: 2, neurons: 4 },
  surveys: [{ t: 2000 }], results: [[0, 0], [1, 1], [2, 4]] };
const large = { ...small, seed: 8, observed: { n: 1000, carriers: 0, neurons: 0 } };
const report = summarize([small, large]);
assert.equal(report.carriers.observed, 0.5);
assert.equal(report.units.observed, 1);
assert.equal(report.carriers.high, 0.501);
assert.equal(report.carriers.low, 0);
assert.throws(() => summarize([small, small]));
assert.throws(() => summarize([small, { ...large, results: [] }]));
console.log('Neutral inheritance passed. Private draws, shared clutches, slot occupancy and an unchanged pedigree.');
