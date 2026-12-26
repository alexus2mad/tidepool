// Fork a mature sea at the same checkpoint four times. Treatment is
// inherited through the primary parent. Each family receives both
// treatments in both environments. Nothing is selected by school score.
// node tools/families.mjs 31 20000 4000
import os from 'node:os';
import { World } from '../src/sim.js';
import { IN, N_HID } from '../src/brain.js';
import { SchoolMeter } from '../src/schools.js';
import { mulberry32 } from '../src/rng.js';

const [seed, warmup, follow] = [31, 20000, 4000].map((fallback, i) => Number(process.argv[i + 2] ?? fallback));
if (![seed, warmup, follow].every(Number.isSafeInteger) || warmup < 0 || follow < 1) {
  throw Error('Expected seed, warm-up ticks and follow-up ticks');
}
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);

const source = new World(seed);
for (let i = 1; i <= warmup; i++) {
  source.step();
  if (i % 5000 === 0) console.error(i, source.creatures.length);
}
const save = JSON.stringify(source.serialize());
const groups = new Map();
for (const c of source.creatures) {
  if (!groups.has(c.species)) groups.set(c.species, []);
  groups.get(c.species).push(c);
}
const eligible = [...groups].filter(([, group]) =>
  group.length >= 4 && group.every(c => !c.genome.gift && c.genome.diet <= 0.3));
const rng = mulberry32(seed ^ 0x377c2a);
const assignment = new Map(eligible.map(([id]) => [id, rng() < 0.5]));

function fork(shelter, flip) {
  const w = World.deserialize(JSON.parse(save)), meter = new SchoolMeter();
  w.opts.drafting = shelter;
  const families = new Map([...assignment].map(([id, arm]) => [id, {
    id, muted: arm !== flip, start: 0, births: 0, alive: 0, descendants: 0, grand: 0,
    deaths: {}, eaten: 0, samples: 0, cover: 0, work: 0, sightings: 0,
  }]));
  const tracked = new Map();
  function register(c, family, depth) {
    if (family.muted) c.wT.fill(0, IN.kinHead * N_HID, (IN.kinHead + 2) * N_HID);
    tracked.set(c.id, { c, family, depth, before: c.eaten });
    if (depth) family.births++;
    else family.start++;
  }
  for (const c of w.creatures) if (families.has(c.species)) register(c, families.get(c.species), 0);
  // Mark offspring immediately, before their first decision. This also
  // handles species splits and lineages that later change diet or gain gifts.
  const reproduce = w.reproduce;
  w.reproduce = function(parent, mate) {
    const line = tracked.get(parent.id), start = this.creatures.length;
    reproduce.call(this, parent, mate);
    if (line) for (let i = start; i < this.creatures.length; i++) {
      register(this.creatures[i], line.family, line.depth + 1);
    }
  };
  for (let t = 1; t <= follow; t++) {
    w.step();
    if (t % meter.o.every) continue;
    meter.sample(w);
    for (const id of meter.members) {
      const line = tracked.get(id);
      if (line) line.family.sightings++;
    }
    for (const c of w.creatures) {
      const f = tracked.get(c.id)?.family;
      if (!f || c.heldBy) continue;
      f.samples++;
      f.cover += c.draft;
      f.work += c.thrust ** 2 * c.size;
    }
  }
  for (const { c, family: f, depth, before } of tracked.values()) {
    f.eaten += c.eaten - before;
    if (!c.alive) f.deaths[c.cause] = (f.deaths[c.cause] || 0) + 1;
    else {
      f.alive++;
      if (depth >= 1) f.descendants++;
      if (depth >= 2) f.grand++;
    }
  }
  const { observations, schooling } = meter.report();
  console.error('fork', shelter, flip, w.creatures.length, schooling);
  return { shelter, flip, observations, schooling, families: [...families.values()] };
}

const forks = [true, false].flatMap(shelter => [false, true].map(flip => fork(shelter, flip)));
console.log(JSON.stringify({ seed, warmup, follow, pop: source.creatures.length, forks }));
