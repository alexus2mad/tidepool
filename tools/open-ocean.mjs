// Observe one unassisted open sea, then replay genomes in separate matched
// challenges. No sampling decision below can affect births, deaths or the RNG.
// node tools/open-ocean.mjs 7 20000 [optional JSON overrides]
// node tools/open-ocean.mjs 101 100000 learning ./lab 30000,60000,100000
import fs from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import { World, OCEAN, SCENARIOS, mutate } from '../src/sim.js';
import { probe } from '../src/probe.js';
import { SchoolMeter } from '../src/schools.js';
import { Trial, TRIAL_TICKS, trialSeed } from '../src/trial.js';
import { mulberry32 } from '../src/rng.js';
import { evasion } from './evasion.mjs';

const seed = Number(process.argv[2] ?? 1), ticks = Number(process.argv[3] ?? 20000);
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(ticks) || ticks < 1) throw Error('Expected a seed and positive tick count');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const [profile = 'open', folder, at] = process.argv.slice(4);
const preset = ['open', 'learning', 'shared'].includes(profile);
const opts = preset ? { ...SCENARIOS[profile].opts } : { ...OCEAN, ...JSON.parse(profile) };
const checkpoints = new Map();
if (folder) {
  fs.mkdirSync(folder, { recursive: true });
  for (const t of (at ?? String(ticks)).split(',').map(Number)) {
    if (!Number.isSafeInteger(t) || t < 1 || t > ticks) throw Error('Checkpoint outside run');
    const file = join(folder, [preset ? profile : 'custom', seed, t].join('-') + '.gz');
    if (fs.existsSync(file)) throw Error('Checkpoint already exists: ' + file);
    checkpoints.set(t, file);
  }
}
const world = new World(seed, opts), meter = new SchoolMeter();
const rng = mulberry32(seed ^ 0x72531), generations = [], samples = [];
let prev = new Set(), first = null, events = 0, plain = 0, adults = 0;
let schoolDonor, lateDonor, evader, best, encounters = 0, minAfterWarmup = null;
const eligible = c => !c.genome.gift && !c.heldBy && c.genome.diet <= 0.3 && c.gen > 0;
const scores = c => probe(c.genome);
// The headline species count can rise while a few species dominate.
// Sample evenness and feeding niches separately, using living bodies.
function diversity(creatures) {
  const counts = new Map(), guilds = [0, 0, 0, 0, 0];
  let sizes = 0, learners = 0, carriers = 0, neurons = 0, slow = 0, students = 0;
  let attuned = 0, young = 0, youngTaught = 0;
  for (const c of creatures) {
    const { mouth, diet } = c.genome;
    counts.set(c.species, (counts.get(c.species) || 0) + 1);
    guilds[diet > 0.5 ? 4 : diet > 0.3 ? 3 : mouth < 1 / 3 ? 0 : mouth < 2 / 3 ? 1 : 2]++;
    sizes += c.size;
    if (c.trace) learners++;
    // A heritable weight alone doesn't guarantee a usable species history.
    if (c.genome.attune) attuned++;
    if (c.shared) students++;
    if (c.age < 150) {
      young++;
      if (c.shared) youngTaught++;
    }
    if (c.genome.extra) {
      carriers++;
      neurons += c.genome.extra.length;
      for (const unit of c.genome.extra) if (unit.slow) slow++;
    }
  }
  let squared = 0;
  for (const n of counts.values()) squared += n * n;
  return { guilds, learners, carriers, neurons, slow, attuned, students, young, youngTaught,
    effective: squared ? creatures.length ** 2 / squared : 0,
    meanSize: sizes / (creatures.length || 1) };
}
const start = performance.now();
for (let t = 1; t <= ticks; t++) {
  world.step();
  if (checkpoints.has(t)) {
    fs.writeFileSync(checkpoints.get(t), gzipSync(JSON.stringify(world.serialize())), { flag: 'wx' });
  }
  if (t > 20000) minAfterWarmup = Math.min(minAfterWarmup ?? Infinity, world.creatures.length);
  if (world.tick % meter.o.every === 0) {
    meter.sample(world);
    const ids = meter.members;
    if (ids.length) {
      first ??= t;
      if (!ids.some(id => prev.has(id))) events++;
      const group = world.creatures.filter(c => ids.includes(c.id));
      if (group.every(eligible)) {
        plain++;
        if (group.filter(c => c.age > 150).length >= 4) adults++;
        for (const c of group) if (!schoolDonor || scores(c).align > scores(schoolDonor).align) schoolDonor = c;
        // No response ranking for this sample. Take the first eligible
        // adult in a sighting during the final fifth of the experiment.
        if (t > ticks * 0.8 && !lateDonor) lateDonor = group.find(c => c.age > 150);
      }
    }
    prev = new Set(ids);
  }
  if (t % 1000 && t !== ticks) continue;
  const prey = world.creatures.filter(eligible);
  let align = 0, flee = 0, approach = 0;
  for (const c of prey) {
    const p = scores(c);
    if (!best || p.align > scores(best).align) best = c;
    if (p.align > 0.3) align++;
    if (p.flee > 0.3) flee++;
    if (p.flee < -0.3) approach++;
    if (c.seeThreat) {
      encounters++;
      if (!evader || p.flee > scores(evader).flee) evader = c;
    }
  }
  if (prey.length) for (let i = 0; i < 4; i++) generations.push(prey[Math.floor(rng() * prey.length)].gen);
  const predators = world.creatures.filter(c => c.genome.diet > 0.5).length;
  samples.push({ t, pop: world.creatures.length, predators, prey: prey.length, align, flee, approach, events, plain, adults, kills: world.stats.kills,
    seen: meter.n.prey, swimming: meter.n.schooling, ungifted: meter.n.plain, schoolPlain: meter.n.plainSchooling,
    adultPlain: meter.adultPlain, grouped: meter.n.grouped, restarts: (world.stats.spawns - 1) / 3,
    established: world.living.filter(s => s.count >= 3).length, gen: world.stats.maxGen, ...diversity(world.creatures) });
  if (t % 10000 === 0) console.error(JSON.stringify(samples.at(-1)));
}
const ms = Math.round(performance.now() - start);
const { observations, schooling, grouped, largest, schoolingUngifted } = meter.report();
// A rough mutation-only reference, with generation depths drawn from the
// observations. Not a matched population. No stress, mating, selection or gifts.
const reference = { n: generations.length, align: 0, flee: 0, approach: 0 };
for (const gen of generations) {
  let g = world.firstCell;
  for (let j = 0; j < gen; j++) g = mutate(g, rng, 1, opts);
  const p = probe(g);
  if (p.align > 0.3) reference.align++;
  if (p.flee > 0.3) reference.flee++;
  if (p.flee < -0.3) reference.approach++;
}
const describe = c => ({ id: c.id, gen: c.gen, species: c.species, align: scores(c).align, flee: scores(c).flee });
function testSchool(c) {
  if (!c) return null;
  const tests = [];
  for (let i = 0; i < 4; i++) {
    const row = {};
    for (const mute of [null, 'kin', 'heading']) {
      const trial = new Trial(c.genome, trialSeed(seed ^ 0xa8d, i), { mute, hunters: 0, confusion: false, drafting: false, lateral: opts.lateral });
      for (let j = 0; j < TRIAL_TICKS; j++) trial.step();
      row[mute || 'intact'] = trial.result().schooling;
    }
    tests.push(row);
  }
  return { ...describe(c), tests };
}
const escape = evader && evasion(evader.genome, seed ^ 0x8aff, { trials: 32, loom: opts.loom });
const report = {
  seed, ticks, opts, ms, first, events, plain, adults, largest, observations, schooling, grouped, schoolingUngifted,
  restarts: (world.stats.spawns - 1) / 3, minAfterWarmup, samples, reference, encounters,
  observed: testSchool(schoolDonor), strongest: testSchool(best), late: testSchool(lateDonor),
  avoidance: evader ? { ...describe(evader), intact: escape.intact, muted: escape.muted } : null,
};
console.log(JSON.stringify(report));
