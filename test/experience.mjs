import assert from 'node:assert/strict';
import { Experience, WINDOW, fitExperience, forecast, evidence, ownForecast } from '../src/experience.js';
import { N_IN, N_OUT, N_HID, N_WEIGHTS, IN, think } from '../src/brain.js';
import { World, OCEAN, cloneGenome, crossover, dnaToGenome, firstCellGenome,
  geneticDistance, genomeToDNA, mutate } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';

// The same observation pays off in one species and misleads the other.
function input(density) {
  const x = new Float32Array(N_IN);
  x[IN.dense] = density;
  return x;
}
const rows = Array.from({ length: 64 }, (_, i) => ({
  family: i % 5, x: i % 2, y: i % 2, time: WINDOW,
}));
const good = fitExperience(rows), bad = fitExperience(rows.map(r => ({ ...r, y: 1 - r.y })));
assert.equal(fitExperience(rows.slice(0, 7)), null);
assert.equal(fitExperience(rows.map(r => ({ ...r, family: 17 }))), null);
assert.ok(forecast(good, 1) > 0.96 && forecast(bad, 1) < 0.04);
assert.equal(forecast(fitExperience(rows.map(r => ({ ...r, y: 0.5 }))), 1), 0.5);
const book = new Experience();
book.books.set(1, { rows: rows.slice() });
book.books.set(2, { rows: rows.map(r => ({ ...r, y: 1 - r.y })) });
assert.equal(book.teach(3, WINDOW), null);
const a = book.teach(1, WINDOW, { ear: 4 }), b = book.teach(1, WINDOW, { ear: 10 });
assert.notEqual(a, b);
assert.deepEqual(a.model, good);
assert.deepEqual(book.teach(2, WINDOW).model, bad);
book.forget(1);
assert.equal(book.teach(1, WINDOW), null);
assert.equal(book.teach(2, 5000), null);
assert.deepEqual(a.model, good);
// One inherited sensory connection. The first decision is silent and
// without downstream weights it cannot issue a motor command.
const c = { shared: a, genome: { attune: 0.8 }, input: input(1), age: 0, intake: 0, cap: 100 };
assert.equal(evidence(c, 2), undefined);
assert.equal(c.shared.mass, 0);
assert.equal(ownForecast(1, 100, 0), 0);
c.age = 1;
c.intake = 0.02 * 0.25;
const lesson = evidence(c, 2);
assert.equal(lesson.mass, 0.02);
assert.ok(Math.abs(ownForecast(c.intake, c.cap, lesson.mass) - 0.6) < 1e-12);
assert.ok(lesson.gain > 0);
// The species-only signal changes with the current sense, independently
// of remembered intake. A personal-only wire ignores that sense.
const msg = model => ({ ...lesson, model, source: { offset: 0, scale: 1 } });
const read = (model, d, intake) => evidence({ ...c, shared: msg(model), input: input(d), intake }, 2).value;
assert.equal(read(good, 1, 0), read(good, 1, 10));
assert.notEqual(read(good, 1, 0), read(good, 0, 0));
assert.equal(read(null, 1, 0.001), read(null, 0, 0.001));
assert.notEqual(read(null, 1, 0.001), read(null, 1, 0.002));
const hid = new Float32Array(N_HID), out = new Float32Array(N_OUT);
think(new Float32Array(N_WEIGHTS), c.input, hid, out, null, null, null, lesson);
assert.ok(hid[4] > 0);
assert.ok(hid.every((v, i) => i === 4 || v === 0));
assert.ok(out.every(v => v === 0));
c.age = 3;
c.input = input(0);
assert.ok(evidence(c, 2).gain < 0);
assert.equal(b.mass, 0);
const individual = { model: null, mass: 0, ear: 4 };
assert.equal(evidence({ ...c, shared: individual }, 2).value,
  ownForecast(c.intake, c.cap, 0.04));
assert.deepEqual(b.model, good);
c.genome.attune = 0;
assert.ok(evidence(c, 2).gain === 0);
assert.equal(fitExperience(rows.map(r => ({ ...r, x: 1 }))).slope, 0);

function mock(i) {
  return { id: i + 1, parentId: i % 8, species: 1, cap: 100, gain: 0, input: input(i % 2), alive: true };
}
const pool = new Experience();
const creatures = Array.from({ length: 60 }, (_, i) => mock(i));
const test = { tick: WINDOW, creatures };
pool.sample(test);
assert.equal(pool.pending.length, 6);
assert.equal(new Set(pool.pending.map(r => r.family)).size, 6);
const saved = pool.pending[0].x;
pool.pending[0].c.input.fill(0);
assert.equal(pool.pending[0].x, saved);
assert.equal(pool.teach(1, WINDOW), null);
for (let t = 2; t <= 54; t++) {
  for (const r of pool.pending) r.gain = r.x > 0 ? 10 : 0;
  test.tick = t * WINDOW;
  pool.sample(test);
  if (t === 5) assert.equal(pool.teach(1, test.tick), null);
}
assert.equal(pool.books.get(1).rows.length, 64);
assert.ok(forecast(pool.teach(1, test.tick).model, 1) > 0.95);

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
marked.ear = 9;
assert.equal(dnaToGenome(genomeToDNA(marked)).genome.ear, 9);
assert.equal(geneticDistance(g, marked), 0);
assert.equal(dnaToGenome(genomeToDNA(marked)).genome.attune, -0.25);
assert.equal(dnaToGenome(genomeToDNA(g)).genome.attune, undefined);
const rng = mulberry32(77);
const values = new Set(Array.from({ length: 40 }, () => {
  const child = crossover(g, marked, rng);
  assert.equal(child.ear, child.attune == null ? undefined : 9);
  return child.attune;
}));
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
console.log('Species experience passed. Held-out cues, family limit, expiry, one evolvable sensory link, inheritance, neutral marker and resume.');
