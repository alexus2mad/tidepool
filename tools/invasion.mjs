// Does turning with kin pay? Two lines of one species, equal in body and
// brain except for how they read the direction and heading of their kin,
// share a sea and breed true. Each seed is played twice from the same start,
// with the lines swapped. A line is
//   responsive  the donor's own brain;
//   rotated     each founder's kin directions turned by its own fixed angle;
//   blank       kin directions ignored (weights zero), the rest intact.
//
// node tools/invasion.mjs [--seed 101] [--ticks 1500] [--local] [--no-hunters]
//                         [--pair responsive-rotated | responsive-blank | rotated-blank]
//                         [--blind [249]]   take the donor from that many blind
//                                           mutants of the founders, not from a sea
//                         [--donor-seed 3] [--donor-ticks 1500]
// One JSON object per run. Judge many seeds together, never one alone.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { World, SCENARIOS, cloneGenome, mutate } from '../src/sim.js';
import { SchoolMeter } from '../src/schools.js';
import { candidates, rotateKin, muteCue } from '../src/trial.js';
import { probe } from '../src/probe.js';
import { mulberry32 } from '../src/rng.js';

export const FOUNDERS = 128; // prey, half of each line, as many as the nursery starts with
export const PAIRS = ['responsive-rotated', 'responsive-blank', 'rotated-blank'];
const nursery = SCENARIOS.nursery.opts;

// The donor is picked by its brain's answer to a made-up cue (probe), before
// any competition. `blind` asks what mutation alone provides, with no sea.
export function findDonor({ seed = 3, ticks = 1500, blind = 0 } = {}) {
  const w = new World(seed, nursery);
  const founders = w.living.map((s) => cloneGenome(s.rep));
  const hunter = founders.find((g) => g.diet > 0.3), prey = founders.filter((g) => g.diet <= 0.3);
  let pool;
  if (blind) {
    const rng = mulberry32(seed ^ 0xb11d);
    pool = Array.from({ length: blind }, (_, i) => ({ gen: 1, genome: mutate(prey[i % prey.length], rng, 1, nursery) }));
    pool.sort((a, b) => probe(b.genome).align - probe(a.genome).align);
  } else {
    for (let t = 0; t < ticks; t++) w.step();
    pool = candidates(w);
  }
  if (!pool.length) throw new Error('No offspring to choose a donor from: use more --donor-ticks');
  const align = probe(pool[0].genome).align;
  return {
    genome: cloneGenome(pool[0].genome), hunter,
    info: { from: blind ? 'blind mutation' : 'nursery', seed, gen: pool[0].gen, align, responsive: pool.filter((c) => probe(c.genome).align > 0.3).length, of: pool.length },
  };
}

// The same places, headings, energies, lifespans and ids in both arms and
// for every pair; only who gets them differs.
export function startArm({ genome, hunter }, { seed, pair = PAIRS[0], swap = false, local = false, hunters = true }) {
  if (!PAIRS.includes(pair)) throw new Error(`Unknown pair ${pair}: use ${PAIRS.join(', ')}`);
  const names = pair.split('-');
  const w = new World(seed, {
    ...nursery, origin: 'soup', initialPop: 0, minPop: 0, localInlet: local,
    mutation: 0, leaps: 0, gifts: false, learning: false, sex: false,
    speciesThreshold: Infinity, // a rotated brain must not count as another species
    plagues: false, // (one species is nearly everyone here, which plagues single out)
  });
  const rng = mulberry32(seed ^ 0x1a5ade), sides = Array.from({ length: FOUNDERS }, (_, i) => i % 2);
  for (let i = FOUNDERS - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [sides[i], sides[j]] = [sides[j], sides[i]];
  }
  const base = { ...cloneGenome(genome), sexual: 0, gift: 0 };
  const sp = w.newSpecies(base, null, 168), line = new Map();
  const spot = () => w.terrain.waterSpot(w.rng, 0.08, 0.55, 15);
  for (const side of sides) {
    const g = cloneGenome(base), angle = rng() * Math.PI * 2, l = swap ? 1 - side : side;
    if (names[l] === 'rotated') rotateKin(g.w, angle); // its own fixed offset, passed on to its young
    else if (names[l] === 'blank') muteCue(g.w);
    line.set(w.spawnCreature(g, { species: sp, ...spot() }).id, l);
  }
  if (hunters) {
    const g = { ...cloneGenome(hunter), sexual: 0 }, enemies = w.newSpecies(g, null, 28);
    for (let i = 0; i < 3; i++) w.spawnCreature(cloneGenome(g), { species: enemies, ...spot() });
  }
  w.updateSpecies();
  return { w, line, names };
}

export function runArm(donor, options) {
  const { w, line, names } = startArm(donor, options), { ticks, swap = false } = options;
  const meter = new SchoolMeter();
  const tally = names.map(() => ({ alive: FOUNDERS / 2, births: 0, eaten: 0, starved: 0, other: 0, lived: 0 }));
  const share = () => (tally[0].alive + tally[1].alive ? tally[0].alive / (tally[0].alive + tally[1].alive) : null);
  const shares = [];
  let watched = w.creatures.filter((c) => line.has(c.id));
  for (let t = 1; t <= ticks; t++) {
    w.step();
    for (const c of w.creatures) {
      if (line.has(c.id) || !line.has(c.parentId)) continue;
      const l = line.get(c.parentId);
      line.set(c.id, l);
      tally[l].births++;
      tally[l].alive++;
      watched.push(c);
    }
    watched = watched.filter((c) => {
      const n = tally[line.get(c.id)];
      n.lived++;
      if (c.alive) return true;
      n.alive--;
      n[c.cause === 'eaten' || c.cause === 'mobbed' ? 'eaten' : c.cause === 'starved' ? 'starved' : 'other']++;
      return false;
    });
    if (w.tick % meter.o.every === 0) meter.sample(w);
    if (t % 250 === 0 || t === ticks) shares.push([t, share()]);
  }
  // how uneven the plankton is: about 0 while it is mixed across the whole sea
  const P = w.fields.P.filter((_, k) => w.fields.water[k]);
  const mean = P.reduce((a, b) => a + b, 0) / P.length;
  const patchiness = Math.sqrt(P.reduce((a, b) => a + (b - mean) ** 2, 0) / P.length) / (mean || 1);
  const { schooling, grouped, largest } = meter.report();
  const lines = Object.fromEntries(names.map((name, l) => {
    const { lived, ...n } = tally[l], per = (k) => (lived ? (n[k] / lived) * 1e5 : 0);
    return [name, { ...n, per100k: { births: per('births'), eaten: per('eaten'), starved: per('starved') } }];
  }));
  return { swap, share: share(), shares, ...lines, hunters: w.creatures.filter((c) => !line.has(c.id)).length, schooling, grouped, largest, patchiness };
}

export function invade(donor, options) {
  const arms = [false, true].map((swap) => runArm(donor, { ...options, swap }));
  const both = arms.every((a) => a.share !== null);
  // above 0.5: the line named first in the pair gained ground
  return { pair: PAIRS[0], ...options, share: both ? (arms[0].share + arms[1].share) / 2 : null, arms };
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--blind');
  if (at >= 0 && !/^\d+$/.test(args[at + 1] ?? '')) args.splice(at + 1, 0, '249');
  const text = (value) => ({ type: 'string', default: value });
  const { values: v } = parseArgs({ args, options: { seed: text('101'), ticks: text('1500'), blind: text('0'), pair: text(PAIRS[0]), 'donor-seed': text('3'), 'donor-ticks': text('1500'), local: { type: 'boolean', default: false }, 'no-hunters': { type: 'boolean', default: false } } });
  const [seed, ticks, blind, donorSeed, donorTicks] = ['seed', 'ticks', 'blind', 'donor-seed', 'donor-ticks'].map((k) => Number(v[k]));
  if (![seed, ticks, blind, donorSeed, donorTicks].every((n) => Number.isSafeInteger(n) && n >= 0) || !ticks) throw new Error('Expected whole numbers, and at least one tick');
  if (!PAIRS.includes(v.pair)) throw new Error(`--pair must be one of ${PAIRS.join(', ')}`);
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const donor = findDonor({ seed: donorSeed, ticks: donorTicks, blind });
  console.log(JSON.stringify({ donor: donor.info, ...invade(donor, { pair: v.pair, seed, ticks, local: v.local, hunters: !v['no-hunters'] }) }));
}
