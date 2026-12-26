// Controlled approaches, independent of the evolving seas. The fixtures
// swim straight to isolate the hunter from the prey's neural policy.
// node tools/lock.mjs 256 2.5 [--legacy] [--examples]
import os from 'node:os';
import { cloneGenome, firstCellGenome, HUNT } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { outputBiasIndex, OUT } from '../src/brain.js';
import { startEncounter, trialSeed } from '../src/trial.js';

const count = Number(process.argv[2] ?? 128), strength = Number(process.argv[3] ?? 2.5);
if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(strength) || strength <= 0) throw Error('Expected positive trials and strength');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);

function approach(seed, formation, lock, frames) {
  const rng = mulberry32(seed);
  const g = firstCellGenome(mulberry32(1));
  g.w.fill(0);
  g.w[outputBiasIndex(OUT.thrust)] = 0.6;
  const { world: w, prey, hunter } = startEncounter(g, seed, 1);
  w.opts.visualLock = lock === 'kin' ? 0 : lock;
  w.opts.confusion = !!lock;
  const species = w.species.get(prey.species);
  const heading = rng() * 2 * Math.PI;
  const angle = rng() * 2 * Math.PI;
  const speed = 0.48 + 0.36 * rng();
  const school = [prey];
  for (let i = 0; i < 6; i++) {
    const x = ((i % 3) - 1) * 12, y = (i < 3 ? 6 : -6);
    if (i && formation === 'alone') break;
    if (i) school.push(w.spawnCreature(cloneGenome(g), { species, x: 500, y: 500 }));
    const c = school[i];
    c.x = 500 + x * Math.cos(angle) - y * Math.sin(angle);
    c.y = 500 + x * Math.sin(angle) + y * Math.cos(angle);
    c.angle = !i || formation === 'parallel' ? heading : rng() * 2 * Math.PI;
    c.hx = Math.cos(c.angle);
    c.hy = Math.sin(c.angle);
    c.vx = c.hx * speed * c.maxSpeed;
    c.vy = c.hy * speed * c.maxSpeed;
  }
  let aim = 0, wait = 0, seized = 0;
  for (let t = 0; t < 300; t++) {
    if (frames) {
      const pose = c => [c.id, c.x, c.y, c.angle, c.size, c.hunt?.phase || 0, +!!c.heldBy].map(v => Math.round(100 * v) / 100);
      frames.push([hunter, ...school].filter(c => c.alive).map(pose));
    }
    w.step();
    if (hunter.hunt && !aim) { aim = 1; wait = hunter.hunt.wait; }
    if (hunter.hunt?.phase === HUNT.hold) seized = 1;
  }
  const kills = school.filter(c => c.cause === 'eaten').length;
  return { aim, wait, seized, kills, atRisk: school.length };
}

const examples = new Map(), unimpeded = [];
for (const lock of process.argv.includes('--legacy') ? [0, strength, 'kin'] : [0, strength]) {
  for (const formation of ['alone', 'parallel', 'scattered']) {
    const totals = {};
    for (let i = 0; i < count; i++) {
      const seed = trialSeed(1771, i), row = approach(seed, formation, lock);
      for (const k in row) totals[k] = (totals[k] || 0) + row[k];
      if (formation !== 'parallel' || !process.argv.includes('--examples')) continue;
      if (lock === 0) unimpeded[i] = row;
      if (lock !== strength || !row.aim) continue;
      const change = Math.sign(row.kills - unimpeded[i].kills);
      if (examples.has(change)) continue;
      const frames = [[], []];
      approach(seed, formation, 0, frames[0]);
      approach(seed, formation, strength, frames[1]);
      examples.set(change, { seed, change, baseline: unimpeded[i], delayed: row, frames });
    }
    console.log(JSON.stringify({ lock, formation, count, ...totals }));
  }
}
if (examples.size) console.log(JSON.stringify({ examples: [...examples.values()] }));
