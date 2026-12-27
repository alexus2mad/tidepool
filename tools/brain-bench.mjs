// Time evolution, excluding I/O, deserialization, rendering and observers.
// Run on a quiet machine. Both builds see each starting sea twice, in
// opposite orders. Report total tick cost AND work per living creature.
// node tools/brain-bench.mjs ../reference/src 600 sea1.gz sea2.gz ...
import fs from 'node:fs';
import os from 'node:os';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World } from '../src/sim.js';

function sample(Build, text, ticks) {
  const w = Build.deserialize(JSON.parse(text));
  const start = w.creatures.length;
  // Finish the allocations above before measuring steps. No explicit GC
  // during the measured interval. Use --expose-gc for both builds or neither.
  globalThis.gc?.();
  let work = 0;
  const begin = performance.now();
  for (let i = 0; i < ticks; i++) {
    work += w.creatures.length;
    w.step();
  }
  const ms = performance.now() - begin;
  return { seed: w.seed, start, end: w.creatures.length, ticks, work, ms,
    perTick: ms / ticks, perCreature: ms * 1000 / work, rng: w.rng.getState() };
}

export function benchmark(ref, files, ticks = 600) {
  if (!files.length || !Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Supply iterations and at least one saved sea');
  const trials = [];
  const read = file => file.endsWith('.gz') ? gunzipSync(fs.readFileSync(file)).toString() : fs.readFileSync(file, 'utf8');
  const first = read(files[0]);
  for (const Build of [ref, World, World, ref]) sample(Build, first, Math.min(300, ticks));
  for (const [i, file] of files.entries()) {
    const data = read(file);
    const res = { ref: [], candidate: [] };
    for (const name of i % 2 ? ['candidate', 'ref', 'ref', 'candidate'] : ['ref', 'candidate', 'candidate', 'ref']) {
      const row = sample(name === 'ref' ? ref : World, data, ticks);
      res[name].push(row);
    }
    for (const [a, b] of Object.values(res)) {
      if (a.rng !== b.rng || a.work !== b.work || a.end !== b.end) throw new Error('Non-repeatable workload');
    }
    const ratio = key => (res.candidate[0][key] + res.candidate[1][key]) / (res.ref[0][key] + res.ref[1][key]);
    trials.push({ seed: res.ref[0].seed, tickRatio: ratio('perTick'), costRatio: ratio('perCreature'), ...res });
    console.error('seed', res.ref[0].seed, 'per tick', ratio('perTick').toFixed(3), 'per creature', ratio('perCreature').toFixed(3));
  }
  return trials;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [folder, ticks, ...files] = process.argv.slice(2);
  const ref = await import(pathToFileURL(resolve(folder, 'sim.js')).href);
  console.log(JSON.stringify({ node: process.version, gc: !!globalThis.gc, trials: benchmark(ref.World, files, +ticks) }));
}
