// Can a chain of mutations alone produce a similar swim? Use the saved
// report to match generation depth, profile and the four tank layouts.
// node tools/shadow.mjs ocean.json [number of independent lines]
import fs from 'node:fs';
import os from 'node:os';
import { World, mutate } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { Trial, TRIAL_TICKS, trialSeed } from '../src/trial.js';

const { seed, opts, late } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const count = Number(process.argv[3] ?? 16);
if (!Number.isSafeInteger(count) || count < 1) throw Error('Expected a positive line count');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const rng = mulberry32(seed ^ 0x7ce839);
const tests = [];
if (late) {
  const founder = new World(seed, opts).firstCell;
  for (let i = 0; i < count; i++) {
    let g = founder;
    for (let t = 0; t < late.gen; t++) g = mutate(g, rng, 1, opts);
    const rows = late.tests.map((_, j) => {
      const row = {};
      for (const mute of [null, 'heading']) {
        const tank = new Trial(g, trialSeed(seed ^ 0xa8d, j), {
          mute, hunters: 0, confusion: false, drafting: false, lateral: opts.lateral,
        });
        for (let t = 0; t < TRIAL_TICKS; t++) tank.step();
        row[mute ?? 'intact'] = tank.result().schooling;
      }
      return row;
    });
    // Some descendants no longer fit the detector's prey definition.
    // Keep those trials identifiable so they can be excluded explicitly.
    tests.push({ diet: g.diet, rows });
  }
}
console.log(JSON.stringify({ seed, generation: late?.gen, tests }));
