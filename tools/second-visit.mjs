// Closed-loop transfer. A fresh copy of a real adult for each visit,
// with at most its learned motor weights restored. Real swimming, intake,
// fatigue, upkeep and harm. No alteration of the donor sea or its DNA.
// node tools/second-visit.mjs sea.gz [sample=16] [optionsJSON]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World, OCEAN, cloneGenome } from '../src/sim.js';
import { F_CELL } from '../src/fields.js';
import { OUT } from '../src/brain.js';
import { trialSeed } from '../src/trial.js';
import { mulberry32 } from '../src/rng.js';
import { pool } from './brain-challenge.mjs';

const mean = (a, f) => a.reduce((s, v) => s + f(v), 0) / a.length;
const sq = x => x * x;

function tank(genome, layout, toxic, opts) {
  const { seed, angle, side, bearing, radius } = layout;
  const w = new World(seed, {
    ...OCEAN, ...opts, width: 500, height: 400, basin: true, origin: 'soup', initialPop: 0,
    minPop: 0, environment: true, parasites: false, plagues: false, whaleFalls: false,
    growth: false, mateMood: 2, krill: false, geysers: 0, plumes: 0, vents: 0,
  }, { empty: true });
  w.tick = 300;
  const f = w.fields, x = w.W / 2, y = w.H / 2;
  const px = x + radius * Math.cos(angle + side * bearing);
  const py = y + radius * Math.sin(angle + side * bearing);
  // The same food, either clean or growing over a toxic seep. Static
  // temperature in the comfort band. The concentration and gradient
  // reach the animal via its ordinary receptors. For a contact-only
  // hazard remove its directional cue, preserving local harm and pain.
  const density = (x, y, width) => Math.exp(-(sq(x - px) + sq(y - py)) / (2 * sq(width)));
  for (let j = 0; j < f.R; j++) for (let i = 0; i < f.C; i++) {
    const k = j * f.C + i, level = density((i + 0.5) * F_CELL, (j + 0.5) * F_CELL, 28);
    f.P[k] = 0.025 + level * 4;
    f.A[k] = 0.12 + level * 21;
    f.D[k] = 0.06 + level * 13;
  }
  w.rebuildSmell();
  w.envSample = function(x, y) {
    this.eT = genome.tOpt;
    this.eTgx = this.eTgy = 0;
    this.eX = toxic ? density(x, y, 21) : 0;
    this.eXgx = opts.contactOnly ? 0 : (px - x) * this.eX * 50 / sq(21);
    this.eXgy = opts.contactOnly ? 0 : (py - y) * this.eX * 50 / sq(21);
  };
  const c = w.spawnCreature(genome, { x, y, angle, age: 210, size: genome.size, gen: 2 });
  return { w, c, px, py };
}

export function visit(genome, layout, toxic, opts, weights, replay, test = false) {
  const { w, c, px, py } = tank(genome, layout, toxic, opts);
  w.opts.learning = !test;
  const learn = w.learn, decisions = [], steps = opts.steps ?? 96;
  if (test) {
    // Initial position, energy, injury, exploration, trace, baseline,
    // hidden state and recurrent outputs all start alike.
    if (weights) c.w = weights.slice();
  } else w.learn = function(o, every) {
    const gain = o.gain, pain = o.pain, first = !o.trace;
    const n = decisions.length;
    decisions.push([gain, pain]);
    if (replay) [o.gain, o.pain] = replay[n] || [0, 0];
    learn.call(this, o, every);
    if (first && weights) o.w.set(weights);
    o.gain = gain;
    o.pain = pain;
  };
  let pain = 0, near = layout.radius, turn = 0;
  const angle = c.angle;
  for (let t = 0; t < steps && c.alive; t++) {
    const carried = c.pain;
    const willThink = c.fresh || (w.tick + 1 + c.id) % w.opts.thinkEvery === 0;
    w.step();
    pain += c.pain - (willThink ? 0 : carried);
    near = Math.min(near, Math.hypot(c.x - px, c.y - py));
    if (t < 12) turn += c.out[OUT.turn] * layout.side / 12;
  }
  return { weights: c.w.slice(), decisions, alive: +c.alive, food: c.eaten, pain,
    turn, close: layout.radius - near, net: c.energy - 0.5 * c.cap,
    heading: layout.side * Math.sin(c.angle - angle), shift: w.learnedShift(c) };
}

// Both directions in every practice pair. A yoked animal receives its
// clone's outcomes from the opposite side with independent exploration.
// Its own actions still determine its position, actual food and pain.
export function lessons(genome, seed, opts = {}) {
  const visits = opts.visits ?? 6;
  if (!(visits > 0 && visits % 2 === 0 && Number.isSafeInteger(visits))) throw new RangeError('Need paired visits');
  const rng = mulberry32(seed);
  const layout = (i, test) => ({
    seed: trialSeed(seed, i), angle: rng() * 2 * Math.PI,
    side: rng() < 0.5 ? -1 : 1, bearing: test ? 1 : 0.55 + 0.35 * rng(), radius: test ? 54 : 38 + 12 * rng(),
  });
  const train = Array.from({ length: visits / 2 }, (_, i) => layout(i, false));
  const hold = [layout(visits, true), layout(visits + 1, true)];
  function evaluate(toxic, weights) {
    const trials = hold.flatMap(l => [-1, 1].map(side => visit(genome, { ...l, side }, toxic, opts, weights, null, true)));
    const record = {};
    for (const k of ['food', 'pain', 'net', 'alive', 'turn', 'close', 'heading', 'shift'])
      record[k] = mean(trials, r => r[k]);
    return record;
  }
  const result = {};
  for (const toxic of [false, true]) {
    let active, yoked;
    for (const l of train) {
      const left = l, right = { ...l, side: -l.side, seed: trialSeed(l.seed, 11) };
      const x = visit(genome, left, toxic, opts, active);
      const y = visit(genome, right, toxic, opts, x.weights);
      active = y.weights;
      const u = visit(genome, left, toxic, opts, yoked, y.decisions);
      yoked = visit(genome, right, toxic, opts, u.weights, x.decisions).weights;
    }
    result[toxic ? 'toxic' : 'clean'] = {
      active: evaluate(toxic, active), yoked: evaluate(toxic, yoked), frozen: evaluate(toxic),
    };
  }
  return result;
}

export function transfer(save, limit = 16, opts = {}) {
  const options = { ...save.opts, ...opts };
  // A seeded shuffle before the learner filter, never a performance sort.
  const donors = pool(save, Infinity, 'memory').filter(d => d.genome.learn > 0.005).slice(0, limit);
  const rows = donors.map(({ id, species, genome }) => {
    const g = cloneGenome(genome);
    if (opts.explore != null) g.explore = opts.explore;
    return { id, species, ...lessons(g, trialSeed(save.seed ^ 0x4b83a13, id), options) };
  });
  return { seed: save.seed, tick: save.tick, opts, donors: rows.length, rows };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, sample = '16', options = '{}'] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  console.log(JSON.stringify(transfer(JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data), +sample, JSON.parse(options))));
}
