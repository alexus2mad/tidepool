import assert from 'node:assert/strict';
import { N_IN } from '../src/brain.js';
import { Experience, WINDOW } from '../src/experience.js';
import { mulberry32 } from '../src/rng.js';
import { World, firstCellGenome } from '../src/sim.js';
import { forecast, observe } from '../tools/experience-forecast.mjs';

const input = () => new Float32Array(N_IN);
const history = (n, y) => ({ rows: Array.from({ length: n }, (_, i) =>
  ({ time: 0, x: 0, family: 50 + i, y })) });

// Two real waves of receipts. Give both parents and two half siblings
// (one via the second parent) conspicuously different earnings. The old
// anonymous row must also drop out, leaving exactly eight clean reports.
const experience = new Experience();
const pulses = [24, 48, 120, 144]; // skip idle time before enrollment
experience.books.set(1, history(1, 1));
experience.books.set(2, history(13, 0)); // daughter species, a tempting exact match
experience.books.set(3, history(12, 0.75));
const fish = id => ({ id, species: 1, input: input(), age: 0, alive: true,
  cap: 100, intake: 0, gain: 0, genome: { diet: 0.1 } });
const clock = {
  tick: 23, seed: 7, opts: { collective: true }, experience, creatures: [],
  species: new Map([1, 2, 3].map(id => [id, { diet: 0.1, parent: id === 2 ? 1 : null }])),
  spawnCreature(genome, id) {
    const c = { ...fish(id), parentId: 1, mateId: 2, genome, gain: 9 };
    this.creatures.push(c);
    return c;
  },
  decide(c, every) {
    c.intake += (c.gain / every - c.intake) * 0.02 * every;
    c.gain = 0;
  },
  step() {
    const t = this.tick = pulses.shift() ?? this.tick + 1;
    if (t <= 144) {
      if (t === 24) this.creatures = [fish(1), { ...fish(3), parentId: 2 }, ...[5, 6, 7, 8].map(fish)];
      if (t === 120) this.creatures = [fish(2), { ...fish(4), parentId: 16, mateId: 1 }, ...[9, 10, 11, 12].map(fish)];
      experience.sample(this);
      for (const c of this.creatures) c.gain = c.id <= 4 ? 10 : 2.5;
      if (t === 144) this.creatures = [];
      return;
    }
    if (t === 145) {
      for (const id of [20, 21]) this.spawnCreature({ diet: 0.1 }, id);
      return;
    }
    if (t === 146) experience.books.set(1, history(20, 0)); // too late for this litter
    if (t === 147) this.spawnCreature({ diet: 0.1 }, 22); // outside enrollment
    for (const c of this.creatures) {
      if ((t - 146) % 5 === 0) this.decide(c, 5);
      c.cap = 200;
      c.gain += t === 170 ? 99 : t < 170 ? 0.25 : 1;
      if (c.id === 21 && t === 154) c.alive = false;
    }
    this.creatures = this.creatures.filter(c => c.alive);
  },
};
const run = observe(clock, { warmup: 121, enrol: 1, follow: 53, fixed: [0.1, 0.5] });
assert.deepEqual(run.birthTicks, [145, 145]);
assert.equal(run.coverage.newborns, 2);
assert.equal(run.coverage.censored, 1);
assert.equal(run.coverage.held, 2);
assert.deepEqual(run.rows.map(r => [r.id, r.t, r.gain, r.y, r.terminal]), [
  [20, 146, 6, 0.6, false], [21, 146, 2.25, 0.225, true], [20, 171, 24, 1, false],
]);
assert.ok(Math.abs(run.rows[0].live.ema - 0.432) < 1e-10);
for (const r of run.rows) {
  assert.equal(r.live.own, 7 / 13);
  assert.equal(r.live.fixed, 0.1);
  assert.equal(r.live.foreign, 0.75);
  assert.equal(r.held.own, 0.25);
  assert.equal(r.held.ocean, 0.25);
  assert.equal(r.held.foreign, undefined);
  assert.equal(r.held.across, undefined);
}

// The same tiny sea with and without observation. One reader species,
// one silent species with a book and one without enough history.
const w = new World(9, { origin: 'soup', initialPop: 0, minPop: 0, width: 600, height: 400,
  basin: true, vents: 0, pebbles: 0, plumes: 0, mutation: 0, sex: false, thinkEvery: 5,
  leaps: 0, gifts: false, collective: true, brood: 2, batch: 0 });
const rng = mulberry32(347);
for (let i = 0; i < 3; i++) {
  const g = firstCellGenome(rng);
  if (!i) { g.attune = 0.5; g.ear = 0; }
  const species = w.newSpecies(g, null, i * 100);
  const b = history(8, 0.25 * (i + 1));
  if (!i) b.rows.forEach((r, j) => { r.x = j % 2; r.y = j % 2; });
  // A real teach on the silent species would prune this row in the world.
  if (i === 1) b.rows.unshift({ ...b.rows[0], time: -2000 });
  if (i === 2) b.rows.pop();
  w.experience.books.set(species.id, b);
  const p = w.spawnCreature(g, { x: 100 + i * 160, y: 200, species, age: 400 });
  p.energy = p.cap;
}
const raw = JSON.stringify(w.serialize()), save = JSON.parse(raw);
const opts = { warmup: 0, enrol: 1, follow: WINDOW };
const result = forecast(save, opts);
assert.deepEqual(result, forecast(save, opts));
assert.equal(JSON.stringify(save), raw);
assert.deepEqual(result.coverage, { newborns: 6, attuned: 2, qualified: 4, readers: 2, held: 0, censored: 0 });
assert.equal(result.live.first.n, 4);
assert.equal(result.live.firstPerFamily.n, 2);
assert.equal(result.live.silent.n, 2);
assert.equal(result.live.readers.n, 2);
assert.equal(result.live.all.scores.across.n, 4);
assert.equal(result.live.later.scores.own.r2, null);
assert.equal(result.residents.n, 1);
assert.equal(result.held.all.n, 0);
const observed = World.deserialize(JSON.parse(raw)), reference = World.deserialize(JSON.parse(raw));
const { rows } = observe(observed, opts);
const live = World.deserialize(JSON.parse(raw));
const measured = observe(live, { ...opts, follow: 150, fixed: [0.05, 0.7] });
const real = World.deserialize(JSON.parse(raw));
const checks = measured.rows.filter(r => r.reader && r.age > 0);
assert.ok(checks.length >= 2);
while (real.tick < measured.end) {
  real.step();
  for (const r of checks) if (r.t === real.tick) {
    const c = real.creatures.find(c => c.id === r.id);
    assert.equal(r.live.own, c.shared.value);
    assert.ok(r.live.fixed >= 0 && r.live.fixed <= 1 && Number.isFinite(r.live.personal));
  }
}
assert.equal(real.rng.getState(), live.rng.getState());
assert.deepEqual(real.serialize(), live.serialize());
for (let i = 0; i < 1 + WINDOW; i++) {
  reference.step();
}
assert.equal(observed.rng.getState(), reference.rng.getState());
assert.deepEqual(observed.serialize(), reference.serialize());
const mean = rows.reduce((s, r) => s + r.y, 0) / rows.length;
const loss = f => rows.reduce((s, r) => s + (r.y - f(r)) ** 2, 0);
const r2 = 1 - loss(r => r.live.own) / loss(() => mean);
assert.ok(Math.abs(result.live.all.scores.own.r2 - r2) < 1e-9);
assert.throws(() => forecast(save, { ...opts, fixed: [0, NaN] }), RangeError);
assert.throws(() => forecast(save, { ...opts, follow: 23 }), RangeError);
assert.throws(() => forecast({ ...save, opts: { ...save.opts, collective: false } }, opts), /collective/);
console.log('Experience forecast passed. Frozen books, family exclusion, decision timing, death and replay neutrality.');
