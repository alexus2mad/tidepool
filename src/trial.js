// A short common-environment test, separate from the viewer's sea. The
// original animals, their learned changes and the world's RNG stay untouched.
import { World, cloneGenome, firstCellGenome, SCENARIOS } from './sim.js?v=202612262339';
import { IN, N_HID, N_IN } from './brain.js?v=202612262339';
import { mulberry32 } from './rng.js?v=202612262339';
import { SchoolMeter } from './schools.js?v=202612262339';
import { lesson as newLesson } from './experience.js?v=202612262339';
import { probe } from './probe.js?v=202612262339';

export const TRIAL_TICKS = 360;
export const COPIES = 16;
export const trialSeed = (seed, i) => (seed ^ Math.imul(0x9e3779b1, i + 1)) >>> 0;

// Deliberately search for an example. This is independent of the tests
// below and must not be interpreted as a random sample of the sea.
export function candidates(world) {
  const prey = world.creatures.filter((c) => c.gen > 0 && c.alive && !c.heldBy && c.genome.diet <= 0.3 && !c.genome.gift);
  return prey.sort((a, b) => probe(b.genome).align - probe(a.genome).align || a.id - b.id);
}

// Rotate the two input columns instead of touching the simulation or its
// random stream. Equivalent to rotating the signal for this fish by a
// fixed random offset. Preserve strength and the angle between the cues.
const pairs = {
  kin: [IN.kin + 1, IN.kinHead],
  bearing: [IN.kin + 1],
  heading: [IN.kinHead],
  threat: [IN.threat],
};
export function rotateKin(w, angle, cue = 'kin') {
  const co = Math.cos(angle), si = Math.sin(angle);
  for (let row = 0; row < N_IN * N_HID; row += N_IN) {
    for (const col of pairs[cue]) {
      const i = row + col, x = w[i], y = w[i + 1];
      w[i] = x * co - y * si;
      w[i + 1] = y * co + x * si;
    }
  }
}

// Silence only the selected direction. Keep distance, count, glow and
// every other pathway intact. No extra random draws from either world.
export function muteCue(w, cue = 'kin') {
  for (let row = 0; row < N_IN * N_HID; row += N_IN) {
    for (const col of pairs[cue]) w.fill(0, row + col, row + col + 2);
  }
}

// Match exploration by swimmer and decision time. A missing swimmer in
// one tank must not shift the other swimmers' exploratory noise.
class PracticeTank extends World {
  decide(c, every) {
    const noise = mulberry32(this.seed ^ Math.imul(this.tick, 0x9e3779b1) ^ Math.imul(c.id, 0x74219e71));
    super.decide(c, every, noise);
  }
}

export class Trial {
  constructor(genome, seed, { rotate = false, mute = null, hunters = 2, confusion = true, drafting = true,
    loom = false, lateral = 0, visualLock = 0, lesson = null, collective = false, plastic = null,
    speciesOnly = false } = {}) {
    const Tank = plastic ? PracticeTank : World;
    const w = this.world = new Tank(seed, {
      ...SCENARIOS.nursery.opts, width: 900, height: 600, basin: true,
      origin: 'soup', initialPop: 0, environment: false, parasites: false,
      ...plastic, learning: !!plastic, credit: mute === 'freeze' ? 0 : plastic?.credit,
      plagues: false, whaleFalls: false, mateMood: 2,
      confusion, drafting, loom, lateral, visualLock,
    }, { empty: true });
    w.tick = 270; // daylight throughout
    w.fields.P.fill(w.opts.inlet * w.opts.fertility);
    this.foraging = !!lesson;
    this.practice = !!plastic;
    if (lesson) {
      // A common food gradient, with food for all three plant guilds.
      // No new teaching samples, births or learned weights in the trial.
      w.opts.collective = collective;
      w.opts.inlet = 0;
      const f = w.fields;
      for (let j = 0; j < f.R; j++) for (let i = 0; i < f.C; i++) {
        const v = 0.5 + 0.5 * Math.sin(i * 0.48 + 1.6 * Math.cos(j * 0.5));
        const k = j * f.C + i;
        f.P[k] = 0.2 + 7 * v;
        f.A[k] = 0.5 + 22 * v;
        f.D[k] = 0.2 + 15 * v;
      }
      w.rebuildSmell();
    }
    this.meter = new SchoolMeter();
    this.elapsed = 0;
    const rng = mulberry32(seed), offset = mulberry32(seed ^ 0xa75ed);
    const sp = w.newSpecies(genome, null, 168);
    this.prey = [];
    for (let i = 0; i < COPIES; i++) {
      const g = cloneGenome(genome);
      // Both copies still pay for the same number of neurons.
      if (mute === 'layer' || mute === 'slow') {
        for (const e of g.extra || []) {
          if (mute === 'layer') e.weight = 0;
          else e.slow = false;
        }
      } else if (mute && mute !== 'experience' && mute !== 'personal' && mute !== 'freeze') muteCue(g.w, mute);
      else if (rotate) rotateKin(g.w, rngAngle(offset));
      const c = w.spawnCreature(g, {
        species: sp, x: w.W / 2 + 100 * (rng() - 0.5), y: w.H / 2 + 100 * (rng() - 0.5),
        angle: rngAngle(rng),
      });
      if (lesson && mute !== 'experience') {
        c.shared = newLesson(mute === 'personal' ? null : lesson, g);
        // A tank has no pre-birth calibration population. Show the raw
        // value for both sources using the same inherited connection.
        if (speciesOnly && c.shared.model) c.shared.source = { offset: 0, scale: 1 };
      }
      this.prey.push(c);
    }
    const hunter = firstCellGenome(rng);
    hunter.size = hunterSize(genome);
    hunter.diet = 0.95;
    hunter.sense = 170;
    const enemies = w.newSpecies(hunter, null, 13);
    for (let i = 0; i < hunters; i++) {
      const a = rngAngle(rng);
      w.spawnCreature(cloneGenome(hunter), {
        species: enemies, x: w.W / 2 + 105 * Math.cos(a), y: w.H / 2 + 105 * Math.sin(a), angle: a + Math.PI,
      });
    }
  }

  step() {
    if (this.elapsed >= TRIAL_TICKS) return;
    this.world.step();
    if (++this.elapsed % this.meter.o.every === 0) this.meter.sample(this.world);
  }

  result() {
    const r = this.meter.report();
    return {
      schooling: r.schooling, largest: r.largest, grouped: r.grouped,
      free: this.prey.filter((c) => c.alive && !c.heldBy).length,
      food: this.prey.reduce((sum, c) => sum + c.eaten, 0) / this.prey.length,
      kills: this.world.stats.kills,
    };
  }
}

const rngAngle = (rng) => rng() * Math.PI * 2;

// Use the family trial's hunter, with one fixed brain across all challenges.
// Large enough to swallow the prey without help.
export const hunterSize = g => Math.max(5.2, 1.1 * g.size);

export function startEncounter(genome, seed, side, muted = false, loom = false) {
  if (genome.gift) throw new Error('Evasion requires a donor without a gift');
  const g = cloneGenome(genome);
  // Before spawnCreature caches the transposed input weights. Peer cues stay live.
  if (muted) {
    for (let row = 0; row < N_IN * N_HID; row += N_IN) {
      g.w.fill(0, row + IN.threat, row + IN.threat + 3);
      g.w[row + IN.closing] = 0;
    }
  }
  const world = new World(seed, {
    ...SCENARIOS.nursery.opts, width: 1000, height: 1000, basin: true, currentStrength: 0,
    origin: 'soup', initialPop: 0, minPop: 0, mateMood: 2, learning: false,
    environment: false, parasites: false, plagues: false, whaleFalls: false, gifts: false, loom,
  }, { empty: true });
  world.tick = 270; // daylight
  world.historyEvery = Infinity; // skip chart probes
  world.fields.P.fill(world.opts.inlet * world.opts.fertility);

  const rng = mulberry32(seed);
  const bearing = side * (Math.PI / 6 + rng() * Math.PI / 3);
  const distance = Math.min(0.9 * g.sense, 42 + 24 * rng());
  const prey = world.spawnCreature(g, { x: world.W / 2, y: world.H / 2, angle: 0 });
  const h = { ...firstCellGenome(mulberry32(1)), size: hunterSize(g), diet: 0.95, sense: 170 };
  const hunter = world.spawnCreature(h, {
    x: prey.x + distance * Math.cos(bearing), y: prey.y + distance * Math.sin(bearing),
    angle: bearing + Math.PI,
  });
  // Both visible and closing from the first decision, even with stealth on.
  for (const c of [prey, hunter]) {
    c.vx = c.hx * c.maxSpeed * 0.5;
    c.vy = c.hy * c.maxSpeed * 0.5;
  }
  return { world, prey, hunter, bearing, distance };
}
