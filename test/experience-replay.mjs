import assert from 'node:assert/strict';
import { World, firstCellGenome, cloneGenome } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { Ancestry, compare } from '../tools/experience-replay.mjs';
import { calibrate, equalize } from '../tools/forecast-source.mjs';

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
// The affine maps match moments without clipping. Fitting them must
// not change a single future decision in the original warmup.
for (const [a, b] of [[{ mean: 0.9, sd: 0.1 }, { mean: 0.05, sd: 0.1 }],
  [{ mean: 0.2, sd: 0.1 }, { mean: 0.18, sd: 0.29 }]]) {
  const fit = equalize(a, b);
  for (const [source, map] of [[a, fit.species], [b, fit.personal]]) {
    assert.ok(map.offset >= -1e-12 && map.offset + map.scale <= 1 + 1e-12);
    assert.ok(Math.abs(map.offset + map.scale * source.mean - fit.mean) < 1e-10);
    assert.ok(Math.abs(map.scale * source.sd - fit.sd) < 1e-10);
  }
}
assert.throws(() => equalize({ mean: 0, sd: 0 }, { mean: 0.4, sd: 0.2 }), RangeError);
assert.throws(() => compare(save, { ...opts, sourceTest: true, conditions: ['live'] }), RangeError);
// Stagger the second cohort's maturity until the first group of readers
// has supplied the warmup data. The empty basin cannot support rebirth.
const staggered = JSON.parse(raw);
for (let i = 0; i < staggered.creatures.length; i++) if (i % 6 >= 2) staggered.creatures[i].age = 120;
const measured = World.deserialize(structuredClone(staggered)), clean = World.deserialize(structuredClone(staggered));
const fit = calibrate(measured, 30);
for (let i = 0; i < 30; i++) clean.step();
assert.equal(JSON.stringify(measured.serialize()), JSON.stringify(clean.serialize()));
assert.ok(fit.sd > 0);
const direct = compare(staggered, { sourceTest: true, warmup: 30, enrol: 1, follow: 160 });
assert.deepEqual(direct.calibration, fit);
assert.deepEqual(direct.conditions, ['live', 'individual', 'constant', 'foreign']);
assert.equal(direct.rows.length, 8);
for (const k of direct.conditions) assert.equal(direct.exposed[k].litters, 2);
assert.ok(direct.rows.every(x => x.n === x.readers && x.offered === ['live', 'foreign'].includes(x.key)));
assert.ok(direct.missingLesson > 0);
for (const k of direct.conditions) {
  const t = direct.totals[k];
  assert.equal(t.eitherParent, t.descendants); // no mating in this basin
  assert.equal(t.anyFirstBirth, t.firstBirth);
}
// Sexual paths. One founder is the mate, two lines overlap, a survivor
// inherits the same line twice, and a late child cannot re-enter.
const tracker = new Ancestry(10);
const [a, b, c, outsider, d, e, f, late, later] = Array.from({ length: 9 }, (_, id) => ({ id, alive: true }));
const x = { t: 1, key: 'live' }, y = { t: 4, key: 'individual' };
const tx = tracker.enter(x, [a, b]), ty = tracker.enter(y, [c]);
assert.equal(tracker.inherit(outsider, a, [d], 6), true);
assert.equal(tracker.inherit(b, c, [e], 7), true);
assert.equal(tracker.inherit(e, d, [f], 11), true);
d.alive = false;
tracker.close(tx);
assert.deepEqual([x.anyFirstBirth, x.eitherParent, x.overlap, x.crossArm, x.splitCredit], [2, 2, 2, 2, 1]);
assert.equal(tracker.inherit(b, null, [late], 12), true);
assert.equal(tracker.inherit(outsider, late, [later], 13), true);
e.alive = false;
tracker.close(ty);
assert.deepEqual([y.anyFirstBirth, y.eitherParent, y.overlap, y.splitCredit], [1, 1, 1, 0.5]);
assert.equal(x.eitherParent, 2);
console.log('Experience replay passed. Whole litters, six balanced arms, unexposed siblings and unchanged source.');
