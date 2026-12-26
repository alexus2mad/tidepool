// Runs a world without rendering and reports ecological health.
// Usage: node test/headless.mjs [ticks] [seed]
import { World } from '../src/sim.js';

// Large clutches change how many generations fit in a season. Allow
// 40k ticks, still require >20 generations and only one original cell.
const ticks = Number(process.argv[2] ?? 40000);
const seed = Number(process.argv[3] ?? 42);
const w = new World(seed);
const t0 = performance.now();
let minPop = Infinity;

for (let i = 1; i <= ticks; i++) {
  w.step();
  if (i > 2000) minPop = Math.min(minPop, w.creatures.length);
  if (i % 2500 === 0) {
    const live = w.livingSpecies();
    const cs = w.creatures;
    const avg = (f) => (cs.reduce((s, c) => s + f(c), 0) / Math.max(1, cs.length)).toFixed(2);
    console.log(
      `t=${String(i).padStart(6)} pop=${String(cs.length).padStart(4)} plants=${w.foodStock()} mouth=${avg((c) => c.genome.mouth)} ` +
        `species=${String(live.length).padStart(3)} gen=${w.stats.maxGen} births=${w.stats.births} spawns=${w.stats.spawns} kills=${w.stats.kills} ` +
        `size=${avg((c) => c.size)} diet=${avg((c) => c.genome.diet)} sense=${avg((c) => c.genome.sense)} ` +
        `top=${live.slice(0, 3).map((s) => `${s.name}(${s.count})`).join(', ')}`,
    );
  }
}

const ms = performance.now() - t0;
console.log(`\n${ticks} ticks in ${(ms / 1000).toFixed(1)}s (${(ms / ticks).toFixed(3)} ms/tick)`);
console.log(`species ever: ${w.nextSpeciesId - 1}, min pop after warm-up: ${minPop}`);

// Sanity assertions: life must be self-sustaining through reproduction, not respawning.
const ok = w.stats.spawns === 1 && w.stats.births > w.stats.spawns * 5 && w.creatures.length >= 20 && w.stats.maxGen > 20;
console.log(ok ? 'PASS: ecosystem is self-sustaining' : 'FAIL: ecosystem is not self-sustaining');
process.exit(ok ? 0 : 1);
