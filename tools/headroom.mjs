// A diagnostic intervention, never used by the simulation. Vary the
// animal's response around its output bias and see what changes in the
// water. Do not confuse hindsight per animal with a feasible policy.
// node tools/headroom.mjs sea.gz [window=24]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World } from '../src/sim.js';
import { OUT, outputBiasIndex } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';

const clamp = v => Math.max(-1, Math.min(1, v));

export function fork(save, ids, key, gain, window = 24, second = gain) {
  const world = World.deserialize(JSON.parse(save));
  const selected = world.creatures.filter(c => ids.has(c.id));
  const rows = selected.map(c => ({ id: c.id, before: c.eaten, cap: c.cap,
    lifetime: c.lifespan, available: c.lifespan - c.age, start: c.energy }));
  const decide = world.decide, from = world.tick;
  world.decide = function(c, every) {
    decide.call(this, c, every);
    if (!ids.has(c.id)) return;
    const k = this.tick - from <= window ? gain : second;
    if (key === 'turn' || key === 'both' || key === 'forced') {
      const base = Math.tanh(c.w[outputBiasIndex(OUT.turn)]);
      const value = key === 'forced' ? k : clamp(base + k * (c.out[OUT.turn] - base));
      c.turn = value * 0.16 * (this.opts.agility !== false ? c.agility : 1) * (c.sprinting ? 0.6 : 1);
    }
    if (key === 'thrust' || key === 'both') {
      const base = Math.tanh(c.w[outputBiasIndex(OUT.thrust)]);
      c.thrust = (1 + clamp(base + k * (c.out[OUT.thrust] - base))) / 2;
    }
  };
  for (let t = 1; t <= 2 * window; t++) {
    world.step();
    if (t === window) selected.forEach((c, i) => {
      rows[i].food = c.eaten - rows[i].before;
      rows[i].net = c.energy - rows[i].start;
    });
  }
  selected.forEach((c, i) => {
    rows[i].second = c.eaten - rows[i].before - rows[i].food;
  });
  return rows;
}

export function headroom(data, window = 24, share = 0.33) {
  const save = JSON.stringify(data), rng = mulberry32(data.seed ^ 0xc7ad29b4);
  const cohort = World.deserialize(JSON.parse(save)).creatures.filter(c =>
    c.gen && c.age >= 150 && c.genome.diet <= 0.3 && !c.heldBy && !c.genome.gift && rng() < share);
  const ids = new Set(cohort.map(c => c.id));
  const paired = fork(save, ids, 'normal', 1, window);
  const run = (key, gain, second) => {
    const rows = fork(save, ids, key, gain, window, second);
    rows.forEach((r, i) => {
      if (paired[i].id !== r.id) throw new Error('Swimmer mismatch');
      const arm = key + gain;
      paired[i][arm] = r.food;
      if (second != null) paired[i][arm + 'then'] = r.second;
    });
  };
  for (const op of ['turn', 'thrust']) {
    for (const k of [0, 0.5, 1.5, 2]) run(op, k);
    run(op, 0.75, 1.25);
    run(op, 1.25, 0.75);
  }
  for (const side of [-1, 1]) run('forced', side);
  return { seed: data.seed, tick: data.tick, window, share, paired };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, t = '24'] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  console.log(JSON.stringify(headroom(JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data), +t)));
}
