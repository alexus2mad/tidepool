import assert from 'node:assert/strict';
import { World, firstCellGenome } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { growUnit } from '../src/circuits.js';
import { compare } from '../tools/neural-replay.mjs';

const w = new World(37, { origin: 'soup', initialPop: 0, minPop: 0, width: 600,
  height: 400, basin: true, vents: 0, pebbles: 0, plumes: 0, mutation: 0, suspension: 1,
  credit: 10, exploration: 0.15, centered: true, learningCap: 0.05 });
const rng = mulberry32(189);
for (let i = 0; i < 8; i++) {
  const g = firstCellGenome(rng);
  g.learn = 0.1;
  g.explore = 0.15;
  growUnit(g, rng, 'both');
  g.extra[0].out = 0;
  g.extra[0].weight = 0.8;
  const x = 100 + (i % 4) * 100;
  const c = w.spawnCreature(g, { x, y: 150 + 80 * (i >> 2), angle: 0.4 * i, age: 500, gen: 2 });
  c.energy = c.cap;
}
const raw = JSON.stringify(w.serialize()), save = JSON.parse(raw);
for (const effect of ['sham', 'units', 'slow', 'learning', 'memory']) {
  const levels = effect === 'memory' ? [0, 1] : [1];
  const a = compare(save, effect, 60, levels);
  assert.deepEqual(a, compare(save, effect, 60, levels));
  for (const { intact, muted, forks } of a.rows) {
    assert.equal(intact.n, 8);
    assert.equal(muted.n, 8);
    assert.equal(forks[0].muted.n, forks[1].intact.n);
    assert.ok(intact.decisions > 0 && muted.decisions > 0);
    assert.ok([intact, muted].every(r => r.descendants <= r.births && r.livingLines <= r.n));
    if (effect === 'sham') {
      assert.deepEqual(forks[0].world, forks[1].world);
      assert.deepEqual(forks[0].muted, forks[1].intact);
      assert.deepEqual(forks[0].intact, forks[1].muted);
      assert.ok(intact.births > 0 && intact.descendants > 0);
    }
  }
}
assert.equal(JSON.stringify(save), raw);

const juvenile = JSON.parse(raw);
juvenile.opts.collective = true;
for (const c of juvenile.creatures.slice(0, 4)) {
  c.age = 40;
  c.g.atn = 0.95;
  c.g.ear = 0;
  c.shared = { model: { n: 20, slope: 0.8, base: 0.2 },
    ear: 0, mass: 0.01, value: 0, gain: 0 };
}
const active = compare(juvenile, 'experience', 45);
const z = active.rows[0];
assert.equal(z.intact.n, 4);
assert.equal(z.muted.n, 4);
assert.deepEqual(active, compare(juvenile, 'experience', 45));
assert.equal(juvenile.creatures[0].shared.mass, 0.01);
assert.equal(compare(save, 'experience', 45).rows[0].intact.n, 0);
console.log('Neural replays passed. Swapped arms, births, primary descent, identical sham, unmodified source.');
