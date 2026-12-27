// Test acquired steering without giving the learner an answer cue. A fish
// passes a fork. A turn routes a share of the available food through each
// side. One side pays, then the other. With a bearing cue the paying
// side varies. In the interaction test, a second cue (smell) independently
// reverses the bearing's meaning. This is an isolated operant assay,
// not an ocean rule. Controls receive matched motor noise or replay the
// food receipts of a different swimmer without controlling that food.
// node tools/plasticity.mjs file.gz [sample=32] [credits=1,10,30]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World, cloneGenome, decodeGenome } from '../src/sim.js';
import { think, IN, OUT, N_HID } from '../src/brain.js';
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
function channel(c, t, bearing, smell = 0) {
  const x = c.input;
  x[IN.food] = bearing;
  x[IN.food + 1] = 0.2;
  x[IN.smell] = smell;
  x[IN.dense] = x[IN.food + 2] = x[IN.speed] = 0.5;
  x[IN.bias] = x[IN.stamina] = 1;
  x[19] = c.out[2];
  x[20] = c.out[3];
  x[21] = Math.sin(t * 2 * c.genome.osc);
}

// No noise, receipts, updates or accumulated state at test time. Training
// cannot change the inherited genome. Keep the training state untouched.
function probeTurn(c, bearing, smell, observe) {
  const copy = { ...c, input: c.input.slice(), hid: new Float32Array(c.hid.length), out: new Float32Array(c.out.length) };
  let score = 0;
  for (let t = 0; t < 24; t++) {
    channel(copy, t, bearing, smell);
    think(copy.w, copy.input, copy.hid, copy.out, copy.genome.leak, copy.wT, copy.genome.extra);
    if (observe) observe(copy.hid);
    score += copy.out[OUT.turn];
  }
  return score / 24;
}

export function reversal(tank, genome, seed, {
  credit = 1, decisions = 160, scale = 0.2, repeats = 2, bearing = 0,
  centered = false, learningCap = 0, persistence = 0, efference = 0,
  interaction = false, delay = 1, span = 1, pulses = false, testBearing = bearing,
  smell = 0.3, range = 0.2, testRange = range,
} = {}) {
  if (interaction && (!bearing || !range)) throw new RangeError('The interaction test needs two cues');
  if (![decisions, repeats, delay, span].every(n => Number.isInteger(n) && n > 0) || delay > decisions)
    throw new RangeError('Invalid decision schedule');
  tank.opts.centered = centered;
  tank.opts.learningCap = learningCap;
  tank.opts.persistence = persistence;
  tank.opts.efference = efference;
  const species = tank.species.get(1) || tank.newSpecies(genome, null, 0);
  const response = c => {
    const contrast = level => (probeTurn(c, testBearing, level) - probeTurn(c, -testBearing, level)) / 2;
    if (interaction) return (contrast(smell + testRange) - contrast(smell - testRange)) / 2;
    return bearing ? contrast(0) : probeTurn(c, 0);
  };
  const signs = new Int8Array(decisions * 3 + 1);
  const context = new Int8Array(signs.length), luck = new Float64Array(signs.length);
  function swim(first, noise, rate, replay) {
    const c = tank.spawnCreature(genome, { x: 300, y: 200, angle: 0, species });
    tank.creatures.length = 0;
    // One random stream per swimmer. One draw per explored output
    // at each decision even in the weight-frozen comparison.
    tank.rng = mulberry32(noise);
    tank.opts.credit = rate;
    const receipts = new Float64Array(signs.length);
    let acquire, reverse;
    for (let t = 0; t <= 3 * decisions; t++) {
      channel(c, t, bearing * signs[t], interaction ? smell + range * context[t] : 0);
      tank.decide(c, 2);
      // The previous receipt has just been applied.
      if (t === decisions) acquire = first * response(c);
      if (t === 3 * decisions) { reverse = -first * response(c); break; }
      const better = signs[t] * context[t] * (t < decisions ? first : -first);
      const share = (1 + better * c.out[OUT.turn]) / 2;
      const earned = pulses ? +(luck[t] < share) : share;
      receipts[t] = earned * scale * 0.06 * c.cap;
      const due = t + 1 - delay;
      c.gain = due < 0 ? 0 : (replay || receipts)[due];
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
    for (let j = 0; j < signs.length; j++) {
      signs[j] = j % span ? signs[j - 1] : bearing && stream() < 0.5 ? -1 : 1;
      context[j] = j % span ? context[j - 1] : interaction && stream() < 0.5 ? -1 : 1;
      if (pulses) luck[j] = stream();
    }
    for (const first of [-1, 1]) {
      const active = swim(first, noise, credit);
      accumulate('active', active);
      accumulate('frozen', swim(first, noise, 0));
      accumulate('yoked', swim(first, other, credit, active.receipts));
    }
  }
  return scores;
}

// A separate, supervised linear decoder asks whether the inherited
// representation can distinguish the four cue combinations at all. Fit
// on the original levels, score on held-out levels. No fitted coefficients
// are passed to an animal. A decoder can succeed where learning fails.
export function decoder(tank, genome, { bearing, testBearing = bearing, smell = 0.3,
  range = 0.2, testRange = range, ridge = 0.001 } = {}) {
  const species = tank.species.get(1) || tank.newSpecies(genome, null, 0);
  const c = tank.spawnCreature(genome, { x: 300, y: 200, angle: 0, species });
  tank.creatures.length = 0;
  const n = N_HID + 1;
  const cases = (a, b) => {
    const rows = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      probeTurn(c, x * a, smell + b * y, hid => rows.push({ x: [1, ...hid.subarray(0, N_HID)], y: x * y }));
    }
    return rows;
  };
  // Normal equations with a small diagonal penalty. The 17x17 matrix
  // is positive definite even in an animal blind to one of the cues.
  const fit = cases(bearing, range);
  const m = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (let i = 0; i < n; i++) {
    for (const { x, y } of fit) {
      for (let j = 0; j < n; j++) m[i][j] += x[i] * x[j];
      m[i][n] += x[i] * y;
    }
    m[i][i] += ridge;
  }
  for (let i = 0; i < n; i++) {
    const diag = m[i][i];
    for (let j = i; j <= n; j++) m[i][j] /= diag;
    for (let k = 0; k < n; k++) if (k !== i) {
      const f = m[k][i];
      for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
    }
  }
  const test = cases(testBearing, testRange);
  let total = 0;
  for (const { x, y } of test) {
    let v = 0;
    for (let i = 0; i < n; i++) v += m[i][n] * x[i];
    total += Math.max(-1, Math.min(1, v)) * y;
  }
  return total / test.length;
}

export function audit(save, { limit, credits = [1, 10, 30], explore, ...options } = {}) {
  const tank = learningTank();
  const donors = sampleDonors(save, limit);
  const readouts = options.interaction ? donors.map(({ id, genome }) =>
    ({ id, score: decoder(tank, genome, options) })) : undefined;
  return { seed: save.seed, tick: save.tick, explore, options, readouts, results: credits.map(credit => {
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
