// Does a carrier's second layer actually change its behaviour?
// One prey, an approaching hunter and an edible patch behind the hunter.
// Measure the decision and its consequences separately. Trials never
// modify the saved ocean, choose an action or teach a motor response.
// node tools/brain-challenge.mjs sea.gz [sample=32] [layer|unit|matched|slow|memory]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { decodeGenome, cloneGenome } from '../src/sim.js';
import { startEncounter, trialSeed } from '../src/trial.js';
import { IN, OUT, N_HID, outputWeight, outputBiasIndex } from '../src/brain.js';
import { F_CELL } from '../src/fields.js';
import { mulberry32 } from '../src/rng.js';

export function conflict(genome, seed, side, { gap = false, mute = false, effect = 'layer', slot, ticks = 240, observe } = {}) {
  if (effect === 'unit' && mute && !genome.extra?.some(e => e.slot === slot))
    throw new RangeError('Choose an existing unit');
  const { world, hunter, prey, bearing, distance } = startEncounter(genome, seed, side, false, true);
  if (mute && effect !== 'memory') for (const unit of prey.genome.extra || []) {
    if (effect === 'slow') unit.slow = false;
    else if (effect === 'layer') unit.weight = 0;
    else if (effect === 'unit') {
      if (unit.slot === slot) unit.weight = 0;
    }
    else throw new Error('Unknown intervention');
  }
  // Keep the resource gradient during the approach instead of filling
  // the tank uniformly. All three diets can eat from the same patch.
  world.opts.inlet = 0;
  const f = world.fields;
  for (let j = 0; j < f.R; j++) for (let i = 0; i < f.C; i++) {
    const k = j * f.C + i;
    const dx = (i + 0.5) * F_CELL - hunter.x, dy = (j + 0.5) * F_CELL - hunter.y;
    const patch = Math.exp(-(dx * dx + dy * dy) / (2 * 39 ** 2));
    f.P[k] = 0.1 + patch * 7;
    f.A[k] = 0.4 + patch * 25;
    f.D[k] = 0.2 + patch * 17;
  }
  world.rebuildSmell();
  const start = world.tick;
  let masked = 0;
  const original = world.decide;
  world.decide = function(c, every) {
    if (c === prey) {
      const age = this.tick - start;
      // A brief loss of direct directional cues. Other senses, the
      // hunter's own perception, collisions and the hunter remain real.
      if (gap && age > 6 && age <= 30) {
        c.input.fill(0, IN.peer, IN.peer + 2);
        c.input.fill(0, IN.threat, IN.threat + 2);
        c.input[IN.closing] = 0;
        masked++;
      }
      if (mute && effect === 'memory') {
        c.input[19] = c.input[20] = 0;
        c.hid.fill(0);
      }
    }
    original.call(this, c, every);
    if (observe && c === prey) observe(c);
  };
  let gapDistance = 0;
  const steering = [];
  let foodSide, threatSide;
  for (let t = 1; t <= ticks && prey.alive; t++) {
    world.step();
    if (t === 1) {
      foodSide = prey.input[IN.food];
      threatSide = prey.input[IN.threat];
    }
    if (t <= 30) steering.push([prey.out[OUT.turn], prey.out[OUT.thrust]]);
    if (t === 30 && prey.alive && !prey.heldBy) gapDistance = Math.hypot(prey.x - hunter.x, prey.y - hunter.y);
  }
  return { bearing, distance, foodSide, threatSide, masked, gapDistance, steering,
    alive: +prey.alive, free: +(prey.alive && !prey.heldBy), food: prey.eaten };
}

// Draw adults without replacement. Do not pick by turning strength,
// observed schools, genotype complexity or the result of a trial.
export function pool(save, limit, effect, seed = save.seed) {
  const rng = mulberry32(seed ^ 0x7a9142d1);
  const held = new Set(save.creatures.flatMap(c => c.hunt?.phase === 3 ? [c.hunt.o] : []));
  const donors = [];
  for (const c of save.creatures) {
    if (!c.gen || c.age < 150 || c.g.diet > 0.3 || c.g.gi || held.has(c.id)) continue;
    const genome = decodeGenome(c.g);
    if ((effect === 'layer' || effect === 'unit') && !genome.extra) continue;
    if (effect === 'slow' && !genome.extra?.some(e => e.slow)) continue;
    donors.push({ id: c.id, species: c.species, gen: c.gen, genome });
  }
  for (let i = donors.length; i > 1; i--) {
    const j = (rng() * i) | 0;
    [donors[j], donors[i - 1]] = [donors[i - 1], donors[j]];
  }
  return donors.slice(0, limit);
}

// A silenced neuron can matter simply because some weight got removed.
// In independent approaches from both sides, measure each path's RMS
// contribution to the same output before the final tanh. Find the smallest
// original path at least that strong and remove just a matching fraction.
// Do not amplify a weak path or silently substitute another output.
export function calibrateLinks(genome, seed) {
  const power = new Float64Array(N_HID + genome.extra.length);
  let decisions = 0;
  function observe(c) {
    for (let i = 0; i < power.length; i++) power[i] += c.hid[i] ** 2;
    decisions++;
  }
  for (const side of [1, -1]) conflict(genome, seed, side, { ticks: 30, observe });
  const links = new Map();
  for (const [j, unit] of genome.extra.entries()) {
    const rms = Math.abs(unit.weight) * Math.sqrt(power[N_HID + j] / decisions);
    if (!(rms > 0)) continue;
    let best = Infinity, idx = -1;
    for (let h = 0; h < N_HID; h++) {
      const s = Math.abs(outputWeight(genome.w, h, unit.out)) * Math.sqrt(power[h] / decisions);
      if (s >= rms && s < best) { idx = h; best = s; }
    }
    if (idx === -1) continue;
    const copy = cloneGenome(genome);
    copy.w[outputBiasIndex(unit.out) + 1 + idx] *= 1 - rms / best;
    links.set(unit.slot, { genome: copy, rms, h: idx, removed: rms / best });
  }
  return links;
}

function difference(a, b) {
  let change = 0, samples = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    change += Math.abs(a[i][0] - b[i][0]) + Math.abs(a[i][1] - b[i][1]);
    samples += 2;
  }
  return { changed: change > 1e-5, meanChange: change / samples };
}

export function challenge(save, limit = 32, effect = 'layer', salt = 0x8ca43f7) {
  if (!['layer', 'unit', 'matched', 'slow', 'memory'].includes(effect)) throw new Error('Unknown intervention');
  const matched = effect === 'matched';
  const kind = matched ? 'unit' : effect;
  const donors = pool(save, limit, kind);
  const rows = [];
  for (const [index, { id, species, gen, genome }] of donors.entries()) {
    const seed = trialSeed(save.seed ^ salt, index);
    const links = matched && calibrateLinks(genome, seed ^ 0x62ac1d59);
    for (const side of [1, -1]) for (const gap of [false, true]) {
      const { steering: a, ...normal } = conflict(genome, seed, side, { gap, effect: kind });
      // Test every inherited slot, with the others and upkeep intact.
      // All slots for one animal share the same unmodified encounter.
      for (const unit of kind === 'unit' ? genome.extra : [null]) {
        const { steering: b, ...ablated } = conflict(genome, seed, side, { gap, effect: kind, mute: true, slot: unit?.slot });
        let comparison = null;
        if (matched && links.has(unit.slot)) {
          const { genome: g, ...link } = links.get(unit.slot);
          const { steering, ...reduced } = conflict(g, seed, side, { gap });
          comparison = { ...link, ...difference(a, steering), reduced };
        }
        rows.push({ id, species, gen, side, gap,
          ...(unit ? { slot: unit.slot, output: unit.out, slow: unit.slow, curve: unit.curve } : {}),
          ...difference(a, b), normal, ablated, ...(matched ? { comparison } : {}) });
      }
    }
  }
  return { seed: save.seed, start: save.tick, donors: donors.length, effect, rows };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, n = '32', effect] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  console.log(JSON.stringify(challenge(JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data), +n, effect)));
}
