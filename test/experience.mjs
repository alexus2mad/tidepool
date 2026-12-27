import assert from 'node:assert/strict';
import { Experience, WINDOW, fitExperience, forecast, modulate } from '../src/experience.js';
import { N_IN, N_OUT } from '../src/brain.js';
import { World, OCEAN, cloneGenome, crossover, dnaToGenome, firstCellGenome,
  geneticDistance, genomeToDNA, mutate } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';

// A cue has the opposite meaning in the other group. Tonic and duplicate
// signals must not cause a singular fit or require a species label in x.
const cue = side => {
  const x = new Float32Array(N_IN);
  x[13] = x[14] = side;
  x[22] = 1;
  return x;
};
const rows = Array.from({ length: 64 }, (_, i) => ({
  family: i % 5, x: cue(i % 2 ? 1 : -1), y: i % 2, time: WINDOW,
}));
const good = fitExperience(rows), bad = fitExperience(rows.map(r => ({ ...r, y: 1 - r.y })));
assert.equal(fitExperience(rows.slice(0, 7)), null);
assert.equal(fitExperience(rows.map(r => ({ ...r, family: 17 }))), null);
assert.ok(forecast(good, cue(1)) > 0.96 && forecast(bad, cue(1)) < 0.04);
assert.equal(forecast(fitExperience(rows.map(r => ({ ...r, y: 0.5 }))), cue(1)), 0.5);
const book = new Experience();
book.books.set(1, { rows: rows.slice() });
book.books.set(2, { rows: rows.map(r => ({ ...r, y: 1 - r.y })) });
assert.equal(book.teach(3, WINDOW), null);
const a = book.teach(1, WINDOW), b = book.teach(1, WINDOW);
assert.notEqual(a, b);
assert.deepEqual(a.model, good);
assert.deepEqual(book.teach(2, WINDOW).model, bad);
book.forget(1);
assert.equal(book.teach(1, WINDOW), null);
assert.equal(book.teach(2, 5000), null);
assert.deepEqual(a.model, good);
const c = { shared: a, genome: { attune: 0.8 }, input: cue(1),
  out: Float32Array.from({ length: N_OUT }, (_, i) => (i - 5) / N_OUT) };
const initial = c.out.slice();
modulate(c, 2);
assert.deepEqual(c.out, initial);
c.input = cue(-1);
modulate(c, 2);
assert.ok(c.shared.gain < 0);
assert.equal(b.average, null);
for (let j = 0; j < c.out.length; j++) {
  assert.equal(Math.sign(c.out[j]), Math.sign(initial[j]));
  assert.ok(Math.abs(c.out[j]) <= Math.abs(initial[j]));
}
c.genome.attune = 0;
c.out.set(initial);
modulate(c, 2);
assert.deepEqual(c.out, initial);

function mock(i) {
  return { id: i + 1, parentId: i % 8, species: 1, cap: 100, gain: 0, input: cue(i % 2 ? 1 : -1), alive: true };
}
const pool = new Experience();
const creatures = Array.from({ length: 60 }, (_, i) => mock(i));
const test = { tick: WINDOW, creatures };
pool.sample(test);
assert.equal(pool.pending.length, 6);
assert.equal(new Set(pool.pending.map(r => r.family)).size, 6);
const saved = pool.pending[0].x[13];
pool.pending[0].c.input.fill(0);
assert.equal(pool.pending[0].x[13], saved);
assert.equal(pool.teach(1, WINDOW), null);
for (let t = 2; t <= 54; t++) {
  for (const r of pool.pending) r.gain = r.x[13] > 0 ? 10 : 0;
  test.tick = t * WINDOW;
  pool.sample(test);
  if (t === 5) assert.equal(pool.teach(1, test.tick), null);
}
assert.equal(pool.books.get(1).rows.length, 64);
assert.ok(forecast(pool.teach(1, test.tick).model, cue(1)) > 0.95);

// An interval starts and ends between decisions. Exclude food before the
// interval and include the last partial outcome even if its reporter dies.
const late = new Experience(), fish = [mock(1), mock(2)];
for (const c of fish) c.gain = 1;
late.sample({ tick: WINDOW, creatures: fish });
fish[0].gain = 4;
late.finish(fish[0]);
fish[0].alive = false;
fish[1].lesson.gain += fish[1].gain + 2;
fish[1].gain = 3;
const after = new Experience();
after.restore(JSON.parse(JSON.stringify(late.serialize())), new Map([[fish[1].id, fish[1]]]));
after.sample({ tick: 2 * WINDOW, creatures: fish });
assert.deepEqual(after.books.get(1).rows.map(r => r.y), [0.3, 0.5]);

const g = firstCellGenome(mulberry32(11));
const marked = cloneGenome(g);
marked.attune = -0.25;
assert.equal(geneticDistance(g, marked), 0);
assert.equal(dnaToGenome(genomeToDNA(marked)).genome.attune, -0.25);
assert.equal(dnaToGenome(genomeToDNA(g)).genome.attune, undefined);
const rng = mulberry32(77);
const values = new Set(Array.from({ length: 40 }, () => crossover(g, marked, rng).attune));
assert.deepEqual(values, new Set([undefined, -0.25]));
assert.equal(crossover(g, marked, rng, 'blend').attune, -0.125);
const signs = new Set(Array.from({ length: 300 }, () => Math.sign(mutate(g, rng, 1, { collective: true }).attune || 0)));
assert.deepEqual(signs, new Set([-1, 0, 1]));

// Between pulses and across extinctions. No school, gene, species or
// outcome is allowed to perturb the ocean RNG when experience is muted.
const opts = { ...OCEAN, circuits: 0.025, centered: true, credit: 30, exploration: 0.15, learningCap: 0.05 };
const ref = new World(1, opts), w = new World(1, { ...opts, collective: 'muted' });
for (let t = 0; t < 2500; t++) {
  w.step();
  ref.step();
  assert.equal(w.rng.getState(), ref.rng.getState());
  assert.equal(w.creatures.length, ref.creatures.length);
}
assert.ok(w.experience.books.size > 0);
for (let t = 0; t < 4 * WINDOW && !w.experience.pending.length; t++) {
  w.step();
  ref.step();
  assert.equal(w.rng.getState(), ref.rng.getState());
}
const s = w.serialize();
assert.ok(s.experience.pending.length);
const r = World.deserialize(JSON.parse(JSON.stringify(s)));
assert.deepEqual(s.experience, r.experience.serialize());
for (const report of r.experience.pending) if (report.c) assert.equal(report.c.lesson, report);
const repeat = World.deserialize(JSON.parse(JSON.stringify(s)));
r.opts.collective = repeat.opts.collective = true;
for (let t = 0; t < 220; t++) { r.step(); repeat.step(); }
assert.ok(JSON.stringify(r.serialize()) === JSON.stringify(repeat.serialize()));
console.log('Species experience passed. Held-out cues, family limit, expiry, no action sign, inheritance, neutral marker and resume.');
