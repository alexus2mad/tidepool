import assert from 'node:assert/strict';
import { World, firstCellGenome, cloneGenome } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { compare } from '../tools/experience-replay.mjs';

const rng = mulberry32(347);
const w = new World(9, { origin: 'soup', initialPop: 0, minPop: 0, width: 600,
  height: 400, basin: true, vents: 0, pebbles: 0, plumes: 0, mutation: 0, sex: false,
  leaps: 0, gifts: false, collective: true, brood: 2, batch: 0 });
for (let index = 0; index < 3; index++) {
  const g = firstCellGenome(rng);
  if (index !== 2) { g.attune = 0.5; g.ear = 1; }
  const species = w.newSpecies(g, null, index * 105);
  for (let i = 0; i < 6; i++) {
    const c = w.spawnCreature(cloneGenome(g), { x: 60 + i * 80, y: 100 + index * 80,
      species, angle: rng() * 6, age: 400, gen: 2 });
    c.energy = c.cap;
  }
  w.experience.books.set(species.id, { rows: Array.from({ length: 32 }, (_, i) => {
    const x = i % 2;
    return { time: w.tick, x, y: (i + index) % 2, family: i % 3 };
  }) });
}
const raw = JSON.stringify(w.serialize()), save = JSON.parse(raw);
const opts = { warmup: 0, enrol: 1, follow: 160 };
const r = compare(save, opts);
assert.deepEqual(r, compare(save, opts));
assert.equal(JSON.stringify(save), raw);
assert.equal(r.rows.length, 18);
for (const key of r.conditions) {
  const t = r.totals[key];
  assert.equal(t.litters, 3);
  assert.equal(t.n, 6);
  assert.equal(t.readers, 4);
  assert.equal(t.sensitive, 4);
  assert.equal(r.exposed[key].litters, 2);
  assert.ok(t.alive <= 6 && t.firstBirth <= 6 && t.fed >= 0 && t.hurt >= 0);
  assert.ok(t.liveGrandchildren <= t.grandchildren);
}
assert.throws(() => compare(save, { conditions: ['fixed'] }), RangeError);
const paired = compare(save, { ...opts, conditions: ['fixed', 'flat', 'constant'], fixed: [0.03, 0.67] });
assert.equal(paired.exposed.fixed.litters, 4);
assert.ok(paired.rows.every(r => r.offered === (!!r.readers && r.key !== 'constant')));
assert.throws(() => compare(save, { conditions: ['foo'] }), RangeError);
assert.throws(() => compare(save, { follow: 0 }), RangeError);
assert.throws(() => compare(save, { conditions: ['old', 'old'] }), RangeError);
assert.throws(() => compare({ ...save, opts: { ...save.opts, collective: false } }, opts),
  /shared experience/);
console.log('Experience replay passed. Whole litters, six balanced arms, unexposed siblings and unchanged source.');
