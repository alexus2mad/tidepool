// node tools/holdout.mjs 101 8000
// Pick live adults without probing them. Take at most one per parent.
// Compare the same hunter starts with intact, muted and left-right
// reversed threat perception. A side swap preserves distance and aspect.
import os from 'node:os';
import { World, cloneGenome, mutate } from '../src/sim.js';
import { IN, N_IN, N_HID } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';
import { probe } from '../src/probe.js';
import { evasion } from './evasion.mjs';

const seed = Number(process.argv[2] ?? 101), ticks = Number(process.argv[3] ?? 8000);
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(ticks) || ticks < 1) throw Error('Expected a seed and positive tick count');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const world = new World(seed);
for (let i = 0; i < ticks; i++) world.step();
const rng = mulberry32(seed ^ 0x1f4d2b9);
const pool = world.creatures.filter(c => c.alive && c.age > 150 && c.gen > 0 && c.genome.diet <= 0.3 && !c.heldBy && !c.genome.gift);
const eligible = pool.length, parents = new Set(), donors = [];
while (pool.length && donors.length < 16) {
  const [c] = pool.splice(Math.floor(pool.length * rng()), 1);
  if (!parents.has(c.parentId)) {
    parents.add(c.parentId);
    donors.push(c);
  }
}
const settings = { loom: true, trials: 8 };
// A rough reference for how often neutral mutations alone can produce
// a signed response at the same depth. It omits stress, sex and selection.
const drift = mulberry32(seed ^ 0x9aca0);
const results = donors.map(c => {
  const flee = probe(c.genome).flee;
  const reference = { n: 32, away: 0, toward: 0 };
  for (let i = 0; i < reference.n; i++) {
    let g = world.firstCell;
    for (let j = 0; j < c.gen; j++) g = mutate(g, drift, 1, world.opts);
    const score = probe(g).flee;
    if (score > 0.3) reference.away++;
    if (score < -0.3) reference.toward++;
  }
  const scene = Math.floor(rng() * 4294967296);
  const flipped = cloneGenome(c.genome);
  for (let h = 0; h < N_HID; h++) flipped.w[h * N_IN + IN.threat] *= -1;
  const { intact, muted } = evasion(c.genome, scene, settings);
  const { intact: reversed } = evasion(flipped, scene, settings);
  return { id: c.id, parent: c.parentId, gen: c.gen, species: c.species, scene, flee, reference, intact, muted, reversed };
});
console.log(JSON.stringify({ seed, ticks, eligible, settings, results, restarts: (world.stats.spawns - 1) / 3 }));
