// One swimmer, one approaching hunter. Each encounter is replayed with
// just the swimmer's threat bearing, proximity and closing speed silenced.
import { trialSeed, startEncounter, hunterSize } from '../src/trial.js';
export { startEncounter };

function run({ world, prey, hunter, bearing }, ticks, early) {
  world.step();
  const turnAway = -Math.sign(bearing) * prey.turn;
  for (let t = 1; t < early && prey.alive; t++) world.step();
  const separation = prey.alive && !prey.heldBy ? Math.hypot(prey.x - hunter.x, prey.y - hunter.y) : 0;
  for (let t = early; t < ticks && prey.alive; t++) world.step();
  return { survival: +prey.alive, free: +(prey.alive && !prey.heldBy), separation, turnAway };
}

// Each trial is one matched pair. Consecutive pairs mirror the same approach.
// Means and intact-minus-muted differences: alive and free fractions at ticks,
// centre distance (px, zero if caught/dead) at early, first turn (rad, + away).
export function evasion(genome, seed, { trials = 8, ticks = 240, early = Math.min(12, ticks), loom = false } = {}) {
  if (![trials, ticks, early].every(n => Number.isSafeInteger(n) && n > 0) || early > ticks)
    throw new RangeError('Expected positive trial and tick counts with early <= ticks');
  const pairs = [];
  for (let i = 0; i < trials; i++) {
    const s = trialSeed(seed, Math.floor(i / 2)), side = i % 2 ? -1 : 1;
    const start = startEncounter(genome, s, side, false, loom);
    const intact = run(start, ticks, early);
    const muted = run(startEncounter(genome, s, side, true, loom), ticks, early);
    pairs.push({ seed: s, side, bearing: start.bearing, distance: start.distance, intact, muted });
  }
  const intact = {}, muted = {}, delta = {};
  for (const key of Object.keys(pairs[0].intact)) {
    intact[key] = pairs.reduce((sum, p) => sum + p.intact[key], 0) / trials;
    muted[key] = pairs.reduce((sum, p) => sum + p.muted[key], 0) / trials;
    delta[key] = intact[key] - muted[key];
  }
  return { trials, ticks, early, hunterSize: hunterSize(genome), intact, muted, delta, pairs };
}
