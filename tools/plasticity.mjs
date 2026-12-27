// Test acquired steering without giving the learner an answer cue. A fish
// passes a fork. A turn routes a share of the available food through each
// side. One side pays, then the other. This is an isolated operant assay,
// not an ocean rule. Controls receive matched motor noise or replay the
// food receipts of a different swimmer without controlling that food.
// node tools/plasticity.mjs file.gz [sample=32] [credits=1,10,30]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World, cloneGenome, decodeGenome } from '../src/sim.js';
import { think, IN, OUT } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';

export function sampleDonors(save, limit = 32) {
  const rng = mulberry32(save.seed ^ 0xd74bc63d);
  const pool = save.creatures.filter(c => c.gen > 0 && c.age >= 150 && c.g.l > 0.005 && !c.g.gi);
  for (let i = pool.length; i > 1; i--) {
    const j = Math.floor(rng() * i);
    [pool[i - 1], pool[j]] = [pool[j], pool[i - 1]];
  }
  return pool.slice(0, limit).map(c => ({ id: c.id, genome: decodeGenome(c.g) }));
}

export function learningTank() {
  return new World(1, { width: 600, height: 400, basin: true, origin: 'soup',
    initialPop: 0, minPop: 0, learning: true, environment: false }, { empty: true });
}

// The optional bearing changes independently of the animal's choices.
// The association with food, including its reversal, is unobservable.
function channel(c, t, bearing) {
  const x = c.input;
  x[IN.food] = bearing;
  x[IN.food + 1] = 0.2;
  x[IN.dense] = x[IN.food + 2] = x[IN.speed] = 0.5;
  x[IN.bias] = x[IN.stamina] = 1;
  x[19] = c.out[2];
  x[20] = c.out[3];
  x[21] = Math.sin(t * 2 * c.genome.osc);
}

// No noise, receipts, updates or accumulated state at test time. Training
// cannot change the inherited genome. Keep the training state untouched.
function probeTurn(c, bearing) {
  const copy = { ...c, input: c.input.slice(), hid: new Float32Array(c.hid.length), out: new Float32Array(c.out.length) };
  let score = 0;
  for (let t = 0; t < 24; t++) {
    channel(copy, t, bearing);
    think(copy.w, copy.input, copy.hid, copy.out, copy.genome.leak, copy.wT, copy.genome.extra);
    score += copy.out[OUT.turn];
  }
  return score / 24;
}

export function reversal(tank, genome, seed, {
  credit = 1, decisions = 160, scale = 0.2, repeats = 2, bearing = 0,
} = {}) {
  const species = tank.species.get(1) || tank.newSpecies(genome, null, 0);
  const response = c => bearing ?
    (probeTurn(c, bearing) - probeTurn(c, -bearing)) / 2 : probeTurn(c, 0);
  const signs = new Int8Array(decisions * 3 + 1);
  function swim(first, noise, rate, replay) {
    const c = tank.spawnCreature(genome, { x: 300, y: 200, angle: 0, species });
    tank.creatures.length = 0;
    // One random stream per swimmer. One draw per explored output
    // at each decision even in the weight-frozen comparison.
    tank.rng = mulberry32(noise);
    tank.opts.credit = rate;
    const receipts = [];
    let acquire, reverse;
    for (let t = 0; t <= 3 * decisions; t++) {
      channel(c, t, bearing * signs[t]);
      tank.decide(c, 2);
      // The previous receipt has just been applied.
      if (t === decisions) acquire = first * response(c);
      if (t === 3 * decisions) { reverse = -first * response(c); break; }
      const better = signs[t] * (t < decisions ? first : -first);
      const share = (1 + better * c.out[OUT.turn]) / 2;
      c.gain = replay ? replay[t] : share * scale * 0.06 * c.cap;
      receipts.push(c.gain);
    }
    return { acquire, reverse, shift: tank.learnedShift(c), receipts };
  }
  const scores = {};
  const accumulate = (key, swim) => {
    const s = scores[key] ??= { acquire: 0, reverse: 0, shift: 0 };
    for (const k in s) s[k] += swim[k] / (2 * repeats);
  };
  const stream = mulberry32(seed);
  for (let i = 0; i < repeats; i++) {
    const noise = (stream() * 0x100000000) >>> 0;
    const other = (stream() * 0x100000000) >>> 0;
    for (let j = 0; j < signs.length; j++) signs[j] = bearing && stream() < 0.5 ? -1 : 1;
    for (const first of [-1, 1]) {
      const active = swim(first, noise, credit);
      accumulate('active', active);
      accumulate('frozen', swim(first, noise, 0));
      accumulate('yoked', swim(first, other, credit, active.receipts));
    }
  }
  return scores;
}

export function audit(save, { limit, credits = [1, 10, 30], explore, ...options } = {}) {
  const tank = learningTank();
  const donors = sampleDonors(save, limit);
  return { seed: save.seed, tick: save.tick, explore, options, results: credits.map(credit => {
    const scores = donors.map(({ id, genome }) => {
      const copy = cloneGenome(genome);
      if (explore != null) copy.explore = explore;
      return { id, learn: copy.learn, ...reversal(tank, copy, save.seed ^ id, { ...options, credit }) };
    });
    return { credit, scores };
  }) };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '.').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, limit, credits, params] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  const save = JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data);
  console.log(JSON.stringify(audit(save, {limit: +(limit ?? 32), credits: credits?.split(',').map(Number), ...JSON.parse(params ?? '{}')})));
}
