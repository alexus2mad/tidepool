// Counterfactual neutral inheritance on a *fixed* Learning ocean pedigree.
// node tools/neutral-circuits.mjs 101 100000 4096 [final-save.gz]
// Tables can be combined across independent seas by replicate index.
import { strict as assert } from 'node:assert';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import { World, mutationRate, SCENARIOS } from '../src/sim.js';
import { MAX_UNITS, UNIT_LOSS } from '../src/circuits.js';
import { mulberry32 } from '../src/rng.js';

const FULL = (1 << MAX_UNITS) - 1;
const count = Array.from({ length: FULL + 1 }, (_, m) => m.toString(2).replaceAll('0', '').length);

// Only slot occupancy is needed. Within-slot changes cannot alter the loss
// or growth probability. A mate contributes an independent draw per slot.
// null is asexual, 0 is a second parent with zero copies.
export function inherit(a, b, rate, gain, rng) {
  let m = b == null ? a : a ^ ((a ^ b) & Math.floor(rng() * (FULL + 1)));
  for (let bit = 1 << (MAX_UNITS - 1); bit; bit >>= 1) {
    if ((m & bit) && rng() < UNIT_LOSS * rate) m ^= bit;
  }
  if (rng() < gain * rate && m !== FULL) {
    let slot = Math.floor(rng() * MAX_UNITS);
    while (m & (1 << slot)) slot = (slot + 1) % MAX_UNITS;
    m |= 1 << slot;
  }
  return m;
}

// Each distinct draw occupies one pedigree row. Siblings from a single
// clutch share it even if they later have very different reproductive lives.
export function record(w, ticks, every = 1000, span = 20000, progress = () => {}) {
  const rows = [{ observations: 0 }], index = new WeakMap(), surveys = [];
  const original = w.reproduce;
  function parent(p) {
    const i = index.get(p);
    if (i !== undefined) return i;
    assert.ok(!p.gen && !p.genome.extra, 'Missing birth in pedigree');
    return 0;
  }
  w.reproduce = function (p, mate) {
    const row = { a: parent(p), b: mate ? parent(mate) : null,
      rate: mutationRate(p, this.opts), observations: 0 };
    const first = this.creatures.length;
    const ret = original.call(this, p, mate);
    const id = rows.push(row) - 1;
    for (let i = first; i < this.creatures.length; i++) index.set(this.creatures[i], id);
    return ret;
  };
  const observed = { n: 0, carriers: 0, neurons: 0 };
  try {
    for (let t = 1; t <= ticks; t++) {
      w.step();
      if (t % every && t !== ticks) continue;
      let carriers = 0, neurons = 0;
      for (const c of w.creatures) {
        const copies = c.genome.extra?.length || 0;
        neurons += copies;
        if (copies) carriers++;
        if (t > ticks - span) rows[parent(c)].observations++;
      }
      const pop = w.creatures.length;
      const sample = { t, pop, carriers, neurons, gen: w.stats.maxGen, kills: w.stats.kills,
        established: w.living.filter(s => s.count >= 3).length };
      surveys.push(sample);
      if (t > ticks - span) {
        observed.n += pop;
        observed.carriers += carriers;
        observed.neurons += neurons;
      }
      progress(sample);
    }
  } finally {
    w.reproduce = original;
  }
  return { rows, surveys, observed, rate: w.opts.circuits, seed: w.seed };
}

export function replay({ rows, observed, rate, seed }, rounds) {
  assert.ok(observed.n > 0 && Number.isSafeInteger(rounds) && rounds > 0);
  // Skip branches with zero sampled descendants. No carrier status,
  // weights, actions or actual neural random numbers enter the simulation.
  const needed = new Uint8Array(rows.length), ancestors = [];
  for (let id = rows.length - 1; id > 0; id--) {
    const { a, b, observations } = rows[id];
    if (!observations && !needed[id]) continue;
    needed[a] = 1;
    if (b != null) needed[b] = 1;
    ancestors.push(id);
  }
  const results = [], mask = new Uint8Array(rows.length);
  for (let j = 0; j < rounds; j++) {
    const rng = mulberry32(Math.imul(seed ^ 0xc53a427b, 0x85ebca6b) ^ Math.imul(j + 1, 0x9e3779b1));
    let carriers = 0, neurons = 0;
    for (let k = ancestors.length - 1; k >= 0; k--) {
      const id = ancestors[k], { a, b, rate: stress, observations } = rows[id];
      const m = mask[id] = inherit(mask[a], b == null ? null : mask[b], stress, rate, rng);
      if (m && observations) {
        carriers += observations;
        neurons += observations * count[m];
      }
    }
    results.push([carriers, neurons]);
  }
  return { seed, observed, litters: rows.length - 1, ancestors: ancestors.length, results };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [s = '101', t = '100000', n = '4096', file] = process.argv.slice(2);
  assert.ok([+s, +t, +n].every(Number.isSafeInteger) && +t > 0 && +n > 0);
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const world = new World(+s, SCENARIOS.learning.opts);
  const tree = record(world, +t, 1000, 20000, r => {
    if (r.t % 5000 === 0) console.error(r.t, r.pop, r.carriers);
  });
  if (file) {
    const saved = JSON.parse(gunzipSync(fs.readFileSync(file)));
    assert.ok(isDeepStrictEqual(saved, JSON.parse(JSON.stringify(world.serialize()))), 'Checkpoint mismatch');
  }
  console.log(JSON.stringify({ ...replay(tree, +n), surveys: tree.surveys, checkedFinal: !!file }));
}
