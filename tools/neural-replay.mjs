// Replay saved oceans with a randomly assigned intervention, then
// reverse the assignment. Every animal in the starting cohort experiences
// both conditions. The label follows the primary parent, not a species ID.
// No selection by performance. Treat seas, not siblings, as replicates.
// node tools/neural-replay.mjs save.json.gz units 4000
// node tools/neural-replay.mjs save.json.gz memory 360 0,1,5
// node tools/neural-replay.mjs save.json.gz experience 4000
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';
import { STRIDE } from '../src/fields.js';

function eligible(c, effect) {
  if (effect === 'experience') return c.gen && c.age < 150 && !c.heldBy && !!c.shared;
  if (!c.gen || c.age < 150 || c.heldBy) return false;
  switch (effect) {
    case 'units': return !!c.genome.extra;
    case 'slow': return c.genome.extra?.some(e => e.slow);
    case 'learning': return c.genome.learn > 0.005;
    case 'memory': return c.genome.diet <= 0.3 && !c.genome.gift;
    case 'sham': return true;
    default: throw new Error('Select units, slow, learning, memory, experience or sham');
  }
}

function arm() {
  return { n: 0, births: 0, alive: 0, descendants: 0, grandchildren: 0, food: 0, pain: 0,
    deaths: {}, decisions: 0, familyFood: 0, familyPain: 0, livingLines: 0 };
}

// The reference for learning is a copy with updates frozen at the fork.
// For slow units it is the same connections with instant response. For
// memory it has no hidden carryover or output feedback between decisions.
// Nulling all extra paths leaves their upkeep and the inherited DNA intact.
function disable(w, decide, c, every, effect, line) {
  if (effect === 'memory') {
    c.hid.fill(0);
    c.input[19] = c.input[20] = 0;
  }
  if (effect === 'learning') {
    const credit = w.opts.credit;
    w.opts.credit = 0;
    decide.call(w, c, every);
    w.opts.credit = credit;
  } else if ((effect === 'units' || effect === 'slow') && c.genome.extra) {
    const extra = c.genome.extra;
    c.genome.extra = line.instant;
    decide.call(w, c, every);
    c.genome.extra = extra;
  } else decide.call(w, c, every);
}

function replay(save, effect, ticks, suspension, flip, salt) {
  const data = JSON.parse(save);
  data.opts.suspension = suspension;
  const w = World.deserialize(data);
  // In a transfer from clear water there is no saved mask. Start it
  // at this ocean's age, including the staggered field updates.
  if (w.fields.silt && !data.fields.silt) {
    for (let j = 0; j < w.fields.R; j++)
      w.fields.stir(j, w.tick - (w.tick - j % STRIDE + STRIDE) % STRIDE);
  }
  const rng = mulberry32(w.seed ^ salt);
  const lines = new Map();
  const result = { intact: arm(), muted: arm() };
  function tag(c, root, depth) {
    // For the experience test only the starting juveniles lose their
    // lessons. Their future offspring still see a normal species history.
    // They retained everything they did before this checkpoint.
    if (effect === 'experience' && root.muted && !depth) c.shared = null;
    const instant = effect === 'slow' ? c.genome.extra?.map(e => ({ ...e, slow: false })) : undefined;
    lines.set(c.id, { c, root, depth, instant, before: c.eaten, pain: -c.pain });
    if (depth) root.arm.births++;
    else root.arm.n++;
  }
  for (const c of w.creatures) if (eligible(c, effect)) {
    const muted = (rng() < 0.5) !== flip;
    tag(c, { muted, arm: muted ? result.muted : result.intact, lives: false }, 0);
  }
  const spawn = w.reproduce;
  w.reproduce = function(parent, mate) {
    const lineage = lines.get(parent.id), first = this.creatures.length;
    spawn.call(this, parent, mate);
    if (lineage) for (let i = first; i < this.creatures.length; i++) {
      tag(this.creatures[i], lineage.root, lineage.depth + 1);
    }
  };
  const decide = w.decide;
  w.decide = function(c, every) {
    const line = lines.get(c.id);
    if (line) {
      line.pain += c.pain;
      line.root.arm.decisions++;
      if (line.root.muted) return disable(this, decide, c, every, effect, line);
    }
    decide.call(this, c, every);
  };
  for (let i = 0; i < ticks; i++) w.step();
  for (const { c, root, depth, before, pain } of lines.values()) {
    const a = root.arm;
    a.familyFood += c.eaten - before;
    a.familyPain += pain + c.pain;
    if (!depth) {
      a.food += c.eaten - before;
      a.pain += pain + c.pain;
      if (c.alive) a.alive++;
      else a.deaths[c.cause] = (a.deaths[c.cause] || 0) + 1;
    } else if (c.alive) {
      if (!root.lives) a.livingLines++;
      root.lives = true;
      a.descendants++;
      if (depth > 1) a.grandchildren++;
    }
  }
  return { flip, ...result, world: { pop: w.creatures.length, births: w.stats.births, kills: w.stats.kills } };
}

export function compare(source, effect, ticks, levels = [source.opts.suspension || 0], salt = 0x2164c19b) {
  if (!Number.isSafeInteger(ticks) || ticks < 1) throw new Error('Positive integer duration required');
  const save = JSON.stringify(source);
  const rows = levels.map(suspension => {
    const forks = [false, true].map(flip => replay(save, effect, ticks, suspension, flip, salt));
    const totals = ['intact', 'muted'].map(key => {
      const a = arm();
      for (const fork of forks) for (const k of Object.keys(a)) {
        if (k === 'deaths') for (const [cause, n] of Object.entries(fork[key].deaths)) a.deaths[cause] = (a.deaths[cause] || 0) + n;
        else a[k] += fork[key][k];
      }
      return a;
    });
    const [intact, muted] = totals;
    if (intact.n !== muted.n) throw new Error('Unmatched founders');
    return { suspension, intact, muted, forks };
  });
  return { seed: source.seed, start: source.tick, ticks, effect, salt, rows };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '.').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, effect = 'units', duration = '4000', levels, salt] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  const save = JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data);
  console.log(JSON.stringify(compare(save, effect, +duration, levels?.split(',').map(Number), salt && +salt)));
}
