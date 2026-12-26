// Short discovery and independent challenges. One seed per invocation.
// node tools/nursery.mjs [seed=3] [ticks=1500] [trials=8] [--estuary]
//   [--separate] [--no-hunters] [--no-confusion] [--no-drafting]
import os from 'node:os';
import { parseArgs } from 'node:util';
import { World, SCENARIOS, cloneGenome } from '../src/sim.js';
import { SchoolMeter } from '../src/schools.js';
import { Trial, TRIAL_TICKS, candidates, trialSeed } from '../src/trial.js';
import { probe } from '../src/probe.js';

const flags = ['separate', 'no-hunters', 'no-confusion', 'no-drafting', 'estuary'];
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(flags.map(k => [k, { type: 'boolean' }])),
});
const [seed = 3, ticks = 1500, trials = 8] = positionals.map(Number);
if (![seed, ticks, trials].every(Number.isSafeInteger) || ticks < 1 || trials < 1)
  throw new Error('Expected an integer seed and positive tick and trial counts');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const scenario = values.estuary ? 'estuary' : 'nursery';
const challenge = { hunters: values['no-hunters'] ? 0 : 2, drafting: !values['no-drafting'], confusion: !values['no-confusion'] };
const w = new World(seed, SCENARIOS[scenario].opts);
const founders = new Map(w.living.map((s) => [s.id, cloneGenome(s.rep)]));
const meter = new SchoolMeter();
for (let t = 0; t < ticks; t++) {
  w.step();
  if (w.tick % meter.o.every === 0) meter.sample(w);
}
const { grouped, schooling, largest, observations } = meter.report();
const prey = candidates(w);
const score = (c) => probe(c.genome).align;
const best = prey[0];
const output = {
  scenario, challenge,
  seed, ticks, births: w.stats.births, kills: w.stats.kills, starved: w.stats.causes?.starved || 0,
  restarts: w.stats.restarts || 0, population: w.creatures.length, observations, grouped, schooling, largest,
  candidates: prey.length, responsive: prey.filter((c) => score(c) > 0.3).length,
};
// Selection by a synthetic turn response, never by the challenge outcomes.
// This tests a capability. It cannot measure population-wide prevalence.
if (best && score(best) > 0.3) {
  const g = best.genome;
  output.candidate = { id: best.id, gen: best.gen, species: best.species, align: score(best) };
  let s = w.species.get(best.species);
  while (s?.parent != null) s = w.species.get(s.parent);
  const ancestor = founders.get(s?.id);
  const arms = { inherited: {}, blank: { mute: 'kin' }, rotated: { rotate: true } };
  if (values.separate) for (const mute of ['heading', 'bearing', 'threat']) arms[mute] = { mute };
  // Keep the descendant body even when testing the founding brain.
  if (ancestor) arms.founderBrain = {};
  output.trials = [];
  for (let t = 0; t < trials; t++) {
    const row = { trialSeed: trialSeed(seed, t) };
    for (const [arm, options] of Object.entries(arms)) {
      const genome = arm === 'founderBrain' ? { ...g, w: ancestor.w, leak: ancestor.leak } : g;
      const trial = new Trial(genome, row.trialSeed, { ...challenge, ...options });
      for (let i = 0; i < TRIAL_TICKS; i++) trial.step();
      row[arm] = trial.result();
    }
    output.trials.push(row);
  }
  output.means = {};
  for (const arm of Object.keys(arms)) {
    output.means[arm] = {};
    for (const k of Object.keys(output.trials[0][arm])) {
      output.means[arm][k] = output.trials.reduce((a, row) => a + row[arm][k], 0) / trials;
    }
  }
}
console.log(JSON.stringify(output, null, 2));
