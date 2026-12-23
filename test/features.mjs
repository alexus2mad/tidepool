// Feature tests: persistence, determinism after load, DNA codes, interventions.
// The parts are independent and run in parallel, each in its own process.
// Usage: node test/features.mjs [part of a name]
import { SimHost } from '../src/host.js';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { instil } from '../src/nature.js';
import { probe } from '../src/probe.js';
import { World, GIFT, genomeToDNA, dnaToGenome, randomGenome, physiology } from '../src/sim.js';
import { think, migrateWeights, outputBiasIndex, DEFAULT_BIAS, N_IN, N_HID, N_OUT, OUT, V2_INPUTS } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';
import { F_CELL } from '../src/fields.js';

// plain open water, so that each test meets only what it sets up
const basin = (seed, opts = {}, more) => {
  const w = new World(seed, { basin: true, width: 2400, height: 1500, ...opts }, more);
  w.tick = Math.round(w.opts.dayLength / 4); // (at noon, when eyes see furthest)
  return w;
};
// a strike and the meal after it take a while: coil, lunge, struggle, swallow
const HUNT_TICKS = 300; // long enough to coil, lunge, hold and swallow
const hunt = (w, prey, ticks = HUNT_TICKS) => {
  for (let i = 0; i < ticks && prey.alive; i++) w.step();
};
// a sea that starts with a crowd of first cells, so that short tests have life to look at
const CROWD = { originCells: 60 };

let failed = 0;
const check = (name, cond, info = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  — ' + info : ''}`);
  if (!cond) failed++;
};
const parts = [];
const part = (name, fn) => parts.push({ name, fn });

part('saves, DNA, interventions', () => {
const w = new World(1234, CROWD);
for (let i = 0; i < 6000; i++) w.step();

// 1. save/load round trip
const json = JSON.stringify(w.serialize());
check('save is reasonably small', json.length < 3_000_000, `${(json.length / 1024).toFixed(0)} KB`);
const a = World.deserialize(JSON.parse(json));
const b = World.deserialize(JSON.parse(json));
check('restored population matches', a.creatures.length === w.creatures.length, `${a.creatures.length}`);
check('restored tick matches', a.tick === w.tick);
check('restored species ids match', [...a.species.keys()].join() === [...w.species.keys()].join());
check('history restored', a.history.length === w.history.length);

// 2. two worlds loaded from the same save evolve identically
for (let i = 0; i < 3000; i++) {
  a.step();
  b.step();
}
const sig = (x) => x.creatures.map((c) => `${c.id}:${c.x.toFixed(3)}:${c.energy.toFixed(3)}`).join('|');
check('loaded worlds are deterministic', sig(a) === sig(b) && a.creatures.length > 0, `${a.creatures.length} alive`);

// 3. a restored world keeps living
let minPop = Infinity;
for (let i = 0; i < 6000; i++) {
  a.step();
  minPop = Math.min(minPop, a.creatures.length);
}
check('restored world stays alive', minPop >= 20, `min pop ${minPop}`);

// 4. DNA codes
const c = w.creatures[0];
const code = genomeToDNA(c.genome, w.species.get(c.species));
const back = dnaToGenome(code);
check(
  'DNA round trip preserves the genome',
  // weights travel as 16-bit steps of 1/2048, so they come back within 1/4096
  back.genome.w.every((v, i) => Math.abs(v - c.genome.w[i]) <= 1 / 4096 + 1e-7) && back.genome.imm === c.genome.imm && Math.abs(back.genome.sexual - c.genome.sexual) < 1e-4,
);
check('DNA carries species name', back.name === w.species.get(c.species).name, back.name);
let threw = false;
try {
  dnaToGenome('hello');
} catch {
  threw = true;
}
check('garbage DNA is rejected', threw);

// 5. invasive species + meteor
const before = w.creatures.length;
const sp = w.introduce(back, 500, 500, 8);
check('introduce adds creatures', w.creatures.length === before + 8 && sp.count === 8);
const killed = w.cull(500, 500, 160); // invaders scatter with sigma 30, so 160 covers them all
check('meteor kills the invaders at ground zero', killed >= 8 && w.species.get(sp.id).extinct !== null, `${killed} killed`);
for (let i = 0; i < 500; i++) w.step();
check('world survives the meteor', w.creatures.length > 20);

// 6. tree of life stays connected after pruning
let orphans = 0;
for (const s of w.species.values()) if (s.parent !== null && !w.species.has(s.parent)) orphans++;
check('no dangling parent links in the tree', orphans === 0, `${orphans} orphans`);
});

part('reefs', () => {
// 8. reefs: watertight, and saved with the world
{
  const r = new World(77, CROWD);
  r.splitOcean();
  const n = r.rocks.length;
  const side = (x) => x >= r.W * 0.25 && x < r.W * 0.75;
  const startSide = new Map(r.creatures.map((c) => [c.id, side(c.x)]));
  let crossed = 0;
  for (let i = 0; i < 3000; i++) {
    r.step();
    for (const c of r.creatures) if (startSide.has(c.id) && startSide.get(c.id) !== side(c.x)) crossed++;
  }
  check('nothing crosses a reef wall', crossed === 0, `${crossed} crossings`);
  const back = World.deserialize(JSON.parse(JSON.stringify(r.serialize())));
  check('reefs survive save/load', back.rocks.length === n && back.insideRock(r.W * 0.25, 100), `${back.rocks.length} rocks`);
}
});

part('legacy brains', () => {
// 7. legacy brains (v1: 20 inputs, v2: 23 inputs, both 5 outputs; v3: 35 inputs, 9 outputs)
// migrate with identical behaviour
for (const [L_IN, L_OUT, map, label] of [
  [20, 5, (i) => (i < 14 ? i : i + 3), 'v1'],
  [23, 5, (i) => i, 'v2'],
  [35, 9, (i) => i, 'v3'],
  [41, 9, (i) => i, 'v3 env'],
  [42, 9, (i) => i, 'v3 bloom'],
  [45, 9, (i) => i, 'v3 alarm'],
  [48, 9, (i) => i, 'v3 cover'],
  [52, 10, (i) => i, 'v3 chase'],
  [63, 13, (i) => i, 'v3 pebbles'],
  [66, 13, (i) => i, 'v3 blood'],
  [72, 13, (i) => i, 'v3 ocean (10 neurons)'],
]) {
  const L_HID = 10; // every brain before the six new neurons
  const legacy = new Float32Array(L_IN * L_HID + (L_HID + 1) * L_OUT).map(() => Math.random() * 2 - 1);
  const legacyThink = (w, input, out) => {
    const hid = new Float32Array(L_HID);
    let k = 0;
    for (let h = 0; h < L_HID; h++) {
      let s = 0;
      for (let i = 0; i < L_IN; i++) s += input[i] * w[k++];
      hid[h] = Math.tanh(s);
    }
    for (let o = 0; o < L_OUT; o++) {
      let s = w[k++];
      for (let h = 0; h < L_HID; h++) s += hid[h] * w[k++];
      out[o] = Math.tanh(s);
    }
  };
  const mw = migrateWeights(legacy);
  let maxErr = 0;
  let choicesOk = true;
  for (let trial = 0; trial < 50; trial++) {
    const li = new Float32Array(L_IN).map(() => Math.random() * 2 - 1);
    // every sense the old brain never had gets a random value: it must have no effect
    const ni = new Float32Array(N_IN).map(() => Math.random() * 2 - 1);
    for (let i = 0; i < L_IN; i++) ni[map(i)] = li[i];
    const lo = new Float32Array(L_OUT), no = new Float32Array(N_OUT);
    legacyThink(legacy, li, lo);
    think(mw, ni, new Float32Array(N_HID), no);
    for (let o = 0; o < L_OUT; o++) maxErr = Math.max(maxErr, Math.abs(lo[o] - no[o]));
    // outputs the old brain never had start in today's default position (bite and mate on; give, clean and sprint off)
    for (let o = L_OUT; o < N_OUT; o++) if (Math.sign(no[o]) !== Math.sign(DEFAULT_BIAS[o] ?? 0)) choicesOk = false;
  }
  check(`${label} brains migrate with identical behaviour`, maxErr < 1e-6 && choicesOk, `max error ${maxErr.toExponential(1)}`);
}
});

part('new abilities start switched off in a fresh world', () => {
// 9. new abilities start switched off in a fresh world
{
  const f = new World(5, { origin: 'soup' });
  const g = f.creatures[0].genome;
  let socialWeights = 0;
  for (let h = 0; h < N_HID; h++) for (let i = V2_INPUTS; i < N_IN; i++) socialWeights += Math.abs(g.w[h * N_IN + i]);
  check('fresh genomes start asexual with silent social senses', f.creatures.every((c) => c.genome.sexual === 0) && socialWeights === 0);
  const imms = new Set(f.creatures.map((c) => c.genome.imm));
  check('immune types vary between soup founders', imms.size > 50, `${imms.size} types`);
}
});

part('learning brains rewire during life', () => {
// 11. learning brains rewire during life, and resume exactly after save/load
{
  const L = new World(21, CROWD);
  for (let i = 0; i < 3000; i++) L.step();
  for (const c of L.creatures) c.genome.learn = 0.8;
  for (let i = 0; i < 2000; i++) L.step();
  const learners = L.creatures.filter((c) => c.w !== c.genome.w);
  const shift = learners.reduce((a, c) => a + L.learnedShift(c), 0) / Math.max(1, learners.length);
  check('learners rewire their brains during life', learners.length > 0 && shift > 0.005, `${learners.length} learners, ${(shift * 100).toFixed(1)}% rewired`);
  const js = JSON.stringify(L.serialize());
  const A = World.deserialize(JSON.parse(js));
  const B = World.deserialize(JSON.parse(js));
  for (let i = 0; i < 1500; i++) {
    A.step();
    B.step();
  }
  const sig2 = (x) => x.creatures.map((c) => `${c.id}:${c.x.toFixed(3)}:${c.energy.toFixed(3)}`).join('|');
  check('learning worlds resume deterministically', sig2(A) === sig2(B) && A.creatures.length > 0, `${A.creatures.length} alive`);
}
});

part('growing up', () => {
// 12. growing up: the young are born small, grow, and only the grown breed
{
  const g = new World(31, CROWD);
  for (let i = 0; i < 6000; i++) g.step();
  // (a starving adult may shrink again, so look at the newborn)
  for (let i = 0; i < 3000 && !g.creatures.some((c) => c.age < 30); i++) g.step();
  const young = g.creatures.filter((c) => c.age < 30);
  const grown = g.creatures.filter((c) => c.size >= c.genome.size * 0.98);
  check('the young are born small and grow up', young.length > 0 && grown.length > 0 && young.every((c) => c.children === 0 && c.size < c.genome.size * 0.9), `${young.length} newborn, ${grown.length} grown`);
}
});

part('single origin', () => {
// 10. single origin: one cell, and every species descends from it
{
  const o = new World(9);
  const one = o.creatures.length === 1 && o.species.size === 1;
  for (let i = 0; i < 15000; i++) o.step();
  const roots = new Set();
  for (const c of o.creatures) {
    let sp = o.species.get(c.species);
    while (sp && sp.parent !== null && o.species.has(sp.parent)) sp = o.species.get(sp.parent);
    roots.add(sp ? sp.id : -1);
  }
  check('life starts from a single cell', one);
  check('all life descends from the first cell', roots.size === 1 && roots.has(1) && o.stats.spawns === 1, `${o.creatures.length} alive, ${o.livingSpecies().length} species, roots ${[...roots]}`);
}
});

part('hiding', () => {
// 13. hiding: a still creature in kelp goes unseen by strangers until they are close
{
  const trial = (kelp, moving, dist) => {
    const H = basin(41, { environment: false }, { empty: true });
    if (kelp) H.kelp = [{ x: 500, y: 500, r: 100 }];
    H.fields.A.fill(kelp === 'bare' ? 0 : 20);
    const mk = (diet, size, x, y) => {
      const g = randomGenome(H.rng);
      g.diet = diet;
      g.size = size;
      g.sense = 150;
      return H.spawnCreature(g, { x, y });
    };
    const hunter = mk(0.8, 5, 500, 500 - dist);
    const prey = mk(0.1, 2.5, 500, 500);
    if (moving) prey.vx = prey.maxSpeed * 0.6;
    H.step();
    return hunter.seePrey === prey;
  };
  check('grazed bare, kelp hides nothing', trial('bare', true, 120) && !trial(true, true, 120));
  check('a still creature in kelp is hidden from strangers', !trial(true, false, 120) && trial(true, false, 20) && trial(false, true, 120));
}
});

part('sprinting', () => {
// 14. sprinting: much faster while the stamina lasts, then winded
{
  const dash = (sprint) => {
    const S = basin(43, { environment: false }, { empty: true });
    const g = randomGenome(S.rng);
    g.w.fill(0);
    g.w[outputBiasIndex(OUT.thrust)] = 5;
    g.w[outputBiasIndex(OUT.sprint)] = sprint ? 5 : -5;
    g.size = 3.4;
    g.sense = 60;
    const c = S.spawnCreature(g, { x: 300, y: 300, energy: 80 });
    let top = 0;
    for (let i = 0; i < 40; i++) {
      S.step();
      top = Math.max(top, Math.hypot(c.vx, c.vy));
    }
    for (let i = 0; i < 80; i++) S.step();
    return { top, stamina: c.stamina, sprinting: c.sprinting };
  };
  const fast = dash(true), slow = dash(false);
  check('sprinting is faster, and runs out', fast.top > slow.top * 1.5 && fast.stamina < 0.3 && !fast.sprinting && slow.stamina === 1, `top ${fast.top.toFixed(2)} vs ${slow.top.toFixed(2)}, stamina left ${fast.stamina.toFixed(2)}`);
}
});

part('poison', () => {
// 15. poison: a poisonous meal costs more than it gives
{
  const meal = (poison) => {
    const P = basin(47, { escape: false, environment: false }, { empty: true });
    const hg = randomGenome(P.rng);
    hg.w.fill(0);
    hg.w[outputBiasIndex(OUT.bite)] = 5;
    hg.diet = 0.9;
    hg.size = 5;
    hg.tox = 0;
    const pg = randomGenome(P.rng);
    pg.w.fill(0);
    pg.diet = 0.05;
    pg.size = 2.5;
    pg.poison = poison;
    const h = P.spawnCreature(hg, { x: 400, y: 400, energy: 60, angle: 0 });
    const p = P.spawnCreature(pg, { x: 404, y: 400 });
    const e0 = h.energy;
    hunt(P, p);
    return { ate: !p.alive, gain: h.energy + h.gut - e0 };
  };
  const clean = meal(0), toxic = meal(1);
  check('poisonous prey hurt whoever eats them', clean.ate && toxic.ate && toxic.gain < 0 && clean.gain > 10, `clean meal ${clean.gain.toFixed(1)}, poisonous meal ${toxic.gain.toFixed(1)}`);
}
});

part('defences travel in DNA', () => {
// 16. defences travel in DNA, and have a price
{
  const g = randomGenome(mulberry32(5));
  g.poison = 0.7;
  g.armour = 0.4;
  const back = dnaToGenome(genomeToDNA(g, null)).genome;
  check('DNA carries poison and armour', Math.abs(back.poison - 0.7) < 1e-3 && Math.abs(back.armour - 0.4) < 1e-3);
  const plain = physiology({ ...g, poison: 0, armour: 0 }), armoured = physiology({ ...g, poison: 0, armour: 1 }), poisonous = physiology({ ...g, poison: 1, armour: 0 });
  check('armour slows and costs upkeep; poison costs upkeep', armoured.maxSpeed < plain.maxSpeed * 0.75 && armoured.basal > plain.basal && poisonous.basal > plain.basal && poisonous.maxSpeed === plain.maxSpeed);
}
});

part('bushes', () => {
// 19. bushes: a still creature inside is hidden even close by; branches slow big bodies far more than small ones
{
  const seen = (moving) => {
    const H = basin(51, { environment: false }, { empty: true });
    H.bushes = [{ x: 500, y: 500, r: 50, age: 0, life: 1e9 }];
    const mk = (diet, size, x, y) => {
      const g = randomGenome(H.rng);
      g.diet = diet;
      g.size = size;
      g.sense = 150;
      return H.spawnCreature(g, { x, y });
    };
    const hunter = mk(0.8, 5, 500, 485);
    const prey = mk(0.1, 2.5, 500, 500);
    if (moving) prey.vx = prey.maxSpeed * 0.6;
    H.step();
    return hunter.seePrey === prey;
  };
  check('a still creature in a bush is hidden even close by; a moving one rustles', !seen(false) && seen(true));
  // a creature swimming straight at a bush: how close to its centre can it get?
  const reach = (size) => {
    const S = basin(53, { environment: false }, { empty: true });
    S.bushes = [{ x: 600, y: 300, r: 50, age: 0, life: 1e9 }];
    S.rebuildLeaves();
    const g = randomGenome(S.rng);
    g.w.fill(0);
    g.w[outputBiasIndex(OUT.thrust)] = 5;
    g.size = size;
    const c = S.spawnCreature(g, { x: 520, y: 304, angle: 0, energy: physiology(g).cap * 0.9 });
    let minD = Infinity;
    for (let i = 0; i < 300; i++) {
      S.step();
      minD = Math.min(minD, Math.hypot((c.x - 600), (c.y - 300)));
    }
    return minD;
  };
  const small = reach(2), big = reach(6);
  check("small bodies slip between a bush's leaves; big ones cannot get in", small < 20 && big > 38, `closest to the centre: small ${small.toFixed(0)} px, big ${big.toFixed(0)} px (radius 50)`);
}
});

part('social choices', () => {
// 20. social choices are the brain's own: only hunger forces eating kin, fights hurt, food and cleaning go to anyone
{
  const pair = (opts, setup) => {
    const P = basin(57, { escape: false, environment: false, ...opts }, { empty: true });
    const ag = randomGenome(P.rng);
    ag.w.fill(0);
    const bg = randomGenome(P.rng);
    bg.w.fill(0);
    return setup(P, ag, bg);
  };
  const kinMeal = (kinHunger, hungry) =>
    pair({ kinHunger, confusion: false }, (P, ag, bg) => {
      ag.w[outputBiasIndex(OUT.bite)] = 5;
      ag.diet = 0.9;
      ag.size = 5;
      bg.diet = 0.05;
      bg.size = 2.5;
      const a = P.spawnCreature(ag, { x: 400, y: 400, angle: 0 });
      if (hungry) a.energy = a.cap * 0.1;
      const b = P.spawnCreature(bg, { x: 404, y: 400, species: P.species.get(a.species) });
      hunt(P, b);
      return !b.alive;
    });
  check('only hunger forces a hunter to eat its own kind (and then its brain decides)', !kinMeal(true, false) && kinMeal(true, true) && kinMeal(false, false));
  const fightOut = pair({}, (P, ag, bg) => {
    ag.w[outputBiasIndex(OUT.attack)] = 5;
    ag.size = 3.4;
    bg.size = 3.4;
    const a = P.spawnCreature(ag, { x: 400, y: 400, energy: 60 });
    const b = P.spawnCreature(bg, { x: 405, y: 400, energy: 60 });
    P.step();
    return { attacker: a.energy, attacked: b.energy };
  });
  check('a creature can choose to attack; it costs the attacker and hurts the one attacked', fightOut.attacked < 60 - 5 && fightOut.attacker < 60, `attacker ${fightOut.attacker.toFixed(1)}, attacked ${fightOut.attacked.toFixed(1)}`);
  const gift = pair({}, (P, ag, bg) => {
    ag.w[outputBiasIndex(OUT.give)] = 5;
    const a = P.spawnCreature(ag, { x: 400, y: 400 });
    a.energy = a.cap * 0.95;
    const b = P.spawnCreature(bg, { x: 405, y: 400 });
    b.energy = b.cap * 0.2;
    const before = b.energy;
    P.step();
    return b.energy - before;
  });
  check('food can be given to a stranger', gift > 0.3, `+${gift.toFixed(2)} energy`);
  const cleaned = pair({}, (P, ag, bg) => {
    ag.w[outputBiasIndex(OUT.clean)] = 5;
    const a = P.spawnCreature(ag, { x: 400, y: 400, energy: 40 });
    const b = P.spawnCreature(bg, { x: 405, y: 400, energy: 40 });
    b.parasites = 0.5;
    P.step();
    return b.parasites;
  });
  check('a cleaner picks parasites off a stranger', cleaned < 0.5 - 0.01, `load 0.5 -> ${cleaned.toFixed(3)}`);
}
});

part('a packed bush gives its occupants away', () => {
// 22. a packed bush gives its occupants away
{
  const crowdTest = (n) => {
    const C = basin(63, { environment: false }, { empty: true });
    C.bushes = [{ x: 500, y: 500, r: 45, age: 0, life: 1e9 }];
    const mk = (diet, size, x, y) => {
      const g = randomGenome(C.rng);
      g.diet = diet;
      g.size = size;
      g.sense = 150;
      return C.spawnCreature(g, { x, y });
    };
    const hunter = mk(0.8, 5, 500, 440);
    const prey = mk(0.1, 2.5, 500, 500);
    const sp = C.species.get(prey.species);
    for (let i = 0; i < n; i++) C.spawnCreature(prey.genome, { x: 500 + ((i % 5) - 2) * 8, y: 500 + (Math.floor(i / 5) - 2) * 8, species: sp });
    C.step();
    return { seen: hunter.seePrey !== null, crowd: prey.crowd };
  };
  const roomy = crowdTest(0), packed = crowdTest(24);
  check('a roomy bush hides its occupants; a packed one gives them away', !roomy.seen && packed.seen && packed.crowd > 1.4, `crowding ${roomy.crowd.toFixed(2)} vs ${packed.crowd.toFixed(2)}`);
}
});

part('well-fed adults keep growing', () => {
// 23. well-fed adults keep growing; starving bodies shrink
{
  const G = basin(71, { environment: false }, { empty: true });
  const g = randomGenome(G.rng);
  g.w.fill(0);
  g.size = 4;
  const c = G.spawnCreature(g, { x: 300, y: 300 });
  c.lifespan = c.baseLife = 6000;
  const life0 = c.lifespan;
  for (let i = 0; i < 2500; i++) {
    c.energy = c.cap * 0.75;
    c.gain = 2; // as if it ate steadily
    c.genome.grow = 0.15;
    G.step();
  }
  const grownTo = c.size, livedLonger = c.lifespan > life0 + 500;
  for (let i = 0; i < 2500; i++) {
    c.energy = c.cap * 0.05;
    G.step();
  }
  check('steady eaters keep growing and live longer; starving bodies shrink', grownTo > 4 * 1.3 && livedLonger && c.size < grownTo * 0.8, `adult 4 -> ${grownTo.toFixed(2)} -> ${c.size.toFixed(2)}`);
}
});

part('hunger', () => {
// 24. hunger: a meal of one's own kind is worth less, and a starving grazer may eat a smaller one of its kind
{
  const meal = (sameSpecies) => {
    const P = basin(73, { escape: false, confusion: false, environment: false }, { empty: true });
    const hg = randomGenome(P.rng);
    hg.w.fill(0);
    hg.w[outputBiasIndex(OUT.bite)] = 5;
    hg.diet = 0.9;
    hg.size = 5;
    const pg = randomGenome(P.rng);
    pg.w.fill(0);
    pg.diet = 0.9;
    pg.size = 3;
    const h = P.spawnCreature(hg, { x: 400, y: 400, angle: 0 });
    h.energy = h.cap * 0.1; // (only hunger forces a meal of its own kind)
    const p = P.spawnCreature(pg, { x: 405, y: 400, energy: 20, ...(sameSpecies ? { species: P.species.get(h.species) } : {}) });
    const e0 = h.energy;
    hunt(P, p);
    return { ate: !p.alive, gain: h.energy + h.gut - e0 };
  };
  const kin = meal(true), stranger = meal(false);
  check('a meal of its own kind is worth less', kin.ate && stranger.ate && kin.gain < stranger.gain * 0.75, `kin ${kin.gain.toFixed(1)}, stranger ${stranger.gain.toFixed(1)}`);
  const P = basin(75, { escape: false, confusion: false, environment: false }, { empty: true });
  const gg = randomGenome(P.rng);
  gg.w.fill(0);
  gg.w[outputBiasIndex(OUT.bite)] = 5;
  gg.diet = 0.05;
  gg.size = 4;
  const a = P.spawnCreature(gg, { x: 400, y: 400, angle: 0 });
  a.energy = a.cap * 0.1;
  const b = P.spawnCreature(gg, { x: 405, y: 400, species: P.species.get(a.species), size: 2.6 });
  hunt(P, b);
  check('a starving grazer may eat a smaller one of its own kind', !b.alive);
}
});

part('strikes and meals', () => {
// 25a. a hunter coils and lunges before it kills; a big prey takes longer to go down, and may break free
{
  const scene = (seed, { prey = 2, hunter = 6, x = 20, thrust = -5, opts = {}, facing = 0, armour = 0 } = {}) => {
    const P = basin(seed, { environment: false, confusion: false, minPop: 0, vents: 0, ...opts }, { empty: true });
    const hg = randomGenome(P.rng);
    hg.w.fill(0);
    hg.w[outputBiasIndex(OUT.bite)] = 5;
    hg.w[outputBiasIndex(OUT.thrust)] = -1;
    Object.assign(hg, { diet: 1, size: hunter, armour: 0, learn: 0, tox: 1 });
    const pg = randomGenome(P.rng);
    pg.w.fill(0);
    pg.w[outputBiasIndex(OUT.thrust)] = thrust;
    pg.w[outputBiasIndex(OUT.sprint)] = thrust > 0 ? 5 : -5;
    Object.assign(pg, { diet: 0, size: prey, armour, poison: 0, learn: 0 });
    const h = P.spawnCreature(hg, { x: 400, y: 400, angle: 0, energy: 60 });
    const p = P.spawnCreature(pg, { x: 400 + x, y: 400, angle: facing });
    p.energy = p.cap * 0.6;
    return { P, h, p };
  };
  const run = (s, ticks = 320) => {
    const seen = { coil: 0, lunge: 0, hold: 0, kinds: [] };
    const note = s.P.noteStrike.bind(s.P);
    s.P.noteStrike = (k, c, o) => (seen.kinds.push(k), note(k, c, o));
    for (let i = 0; i < ticks && s.p.alive && !seen.kinds.some((k) => k === 'miss' || k === 'graze' || k === 'free'); i++) {
      s.P.step();
      if (s.h.hunt) seen[['', 'coil', 'lunge', 'hold', 'hold'][s.h.hunt.phase]]++;
    }
    return seen;
  };
  const sure = { opts: { strikeSure: 1 } };
  const s = scene(301, { ...sure }), a = run(s);
  check('a hunter coils, then lunges, then has its prey', !s.p.alive && a.coil >= 6 && a.lunge >= 1 && a.kinds[0] === 'gulp', JSON.stringify(a));
  const big = scene(302, { ...sure, prey: 4.6, hunter: 6, x: 22, opts: { escape: false } }), b = run(big);
  check('a big prey takes longer to go down than a small one', !big.p.alive && b.hold > a.hold * 3, `${a.hold} and ${b.hold} ticks in the jaws`);
  check('prey is locked in the teeth for one and a half to three seconds', b.hold >= 125 && b.hold <= 245 && b.kinds.filter((k) => k === 'thrash').length >= 2, `${b.hold} ticks in all, ${b.kinds.filter((k) => k === 'thrash').length} bouts of thrashing`);
  let free = 0, eaten = 0, fled = 0, tired = 0;
  const when = [];
  for (let i = 0; i < 40; i++) {
    const q = scene(310 + i, { ...sure, prey: 4.6, x: 22 }), r = run(q);
    if (r.kinds.includes('free')) free++, when.push(r.hold);
    else if (!q.p.alive) eaten++;
    const weak = scene(310 + i, { ...sure, prey: 4.6, x: 22 });
    weak.p.stamina = 0.1;
    if (run(weak).kinds.includes('free')) tired++;
    const away = scene(360 + i, { prey: 3, x: 24, thrust: 5 });
    away.p.vx = 2;
    run(away);
    if (away.p.alive) fled++;
  }
  check('a big prey sometimes breaks free, more often not', free >= 4 && eaten > free, `${free} of 40 broke free, ${eaten} eaten`);
  when.sort((x, y) => x - y);
  check('it may tear loose at any time, not only at once', when[when.length - 1] - when[0] > 40, `after ${when[0]} to ${when[when.length - 1]} ticks`);
  check('a tired prey breaks free less often', tired < free, `${tired} against ${free}`);
  check('a prey already sprinting away mostly escapes the lunge', fled >= 24, `${fled} of 40`);

  // a meal is worth as much swallowed bit by bit as whole
  const w = scene(303, { ...sure, prey: 3.5, hunter: 7, x: 24 }), worth = w.P.nutrition(w.p) * w.P.opts.meatGain;
  let got = 0;
  const sw = w.P.swallow.bind(w.P);
  w.P.swallow = (c, e) => ((got += e), sw(c, e));
  run(w);
  check('a meal swallowed bit by bit is worth the whole prey', !w.p.alive && Math.abs(got - worth) < worth * 0.03, `${got.toFixed(1)} of ${worth.toFixed(1)}`);

  // a rival grabs the other end: one of them wins it, it is torn, or it slips away
  {
    const ends = {}, tugs = [];
    let balanced = true, saved = null;
    for (let i = 0; i < 40; i++) {
      const q = scene(410 + i, { ...sure, prey: 4.4, x: 22 }), P = q.P;
      for (let t = 0; t < 60 && !q.p.heldBy; t++) P.step();
      if (!q.p.heldBy) continue;
      const r = P.spawnCreature(q.h.genome, { x: q.p.x + 26, y: q.p.y, angle: Math.PI, energy: 40 });
      r.species = q.h.species + 1000; // a stranger
      P.species.set(r.species, { ...P.species.get(q.h.species), id: r.species, count: 1 });
      r.hunt = null;
      let n = 0, was = false;
      for (let t = 0; t < 400 && q.p.alive && (t < 60 || q.p.heldBy); t++) {
        P.step();
        if (q.p.rival) {
          if (!saved && n > 5) saved = JSON.stringify(P.serialize());
          was = true;
          n++;
          if (q.p.rival.hunt.o !== q.p || q.p.heldBy === q.p.rival) balanced = false;
        }
      }
      if (!was) continue;
      tugs.push(n);
      const end = q.p.alive ? 'escaped' : q.p.cause === 'mobbed' ? 'torn' : q.p.killer === q.h ? 'kept' : 'stolen';
      ends[end] = (ends[end] || 0) + 1;
      if (end === 'torn' && !P.food.some((f) => f.t === 4)) balanced = false;
      if (q.h.hunt && q.h.hunt.o === q.p || r.hunt && r.hunt.o === q.p) balanced = false;
    }
    check('a rival can win, lose or tear the prey, or let it slip', balanced && ends.kept > 0 && ends.stolen > 0 && ends.torn > 0, JSON.stringify(ends));
    const one = World.deserialize(JSON.parse(saved)), two = World.deserialize(JSON.parse(saved));
    const both = one.creatures.some((c) => c.rival && c.heldBy && c.rival !== c.heldBy);
    for (let i = 0; i < 150; i++) one.step(), two.step();
    const sig = (x) => x.creatures.map((c) => `${c.id}:${c.x}:${c.energy}:${c.gut}`).join();
    check('a tug of war goes on after saving and loading', both && sig(one) === sig(two), `${tugs.length} tugs, ${Math.min(...tugs)} to ${Math.max(...tugs)} ticks`);
  }

  // a hunter that dies with prey in its jaws lets go
  const d = scene(304, { ...sure, prey: 4.6, x: 22, opts: { escape: false } });
  while (!d.p.heldBy) d.P.step();
  d.P.die(d.h, 'old age');
  d.P.step();
  check('prey is free when its hunter dies', d.p.alive && d.p.heldBy === null);

  // a save in the middle of a meal
  const m = scene(305, { ...sure, prey: 4.6, x: 22, opts: { escape: false } });
  while (!(m.h.hunt && m.h.hunt.share > 0.2)) m.P.step();
  const json = JSON.stringify(m.P.serialize());
  const one = World.deserialize(JSON.parse(json)), two = World.deserialize(JSON.parse(json));
  const held = one.creatures.some((c) => c.heldBy && c.heldBy.hunt.o === c);
  for (let i = 0; i < 60; i++) one.step(), two.step();
  const sig = (x) => x.creatures.map((c) => `${c.id}:${c.x}:${c.energy}:${c.gut}`).join();
  check('a meal goes on after saving and loading', held && one.creatures.length === 1 && one.creatures[0].gut > 0 && sig(one) === sig(two));
  // a sea saved before prey was held in the teeth
  const old = JSON.parse(json);
  for (const c of old.creatures) if (c.hunt) for (const k of ['stage', 'lock', 'at', 'rel', 'grip', 'thrash', 'bout', 'side', 'room', 'tug']) delete c.hunt[k];
  const past = World.deserialize(old);
  for (let i = 0; i < 80; i++) past.step();
  check('a meal from an older save is finished', past.creatures.length === 1 && past.creatures.every((c) => Number.isFinite(c.x + c.energy)));
}
});

part('food chain', () => {
// 25c. when the followed creature is eaten, the host goes on with its eater, and with that one's eater
{
  const P = basin(330, { environment: false, minPop: 0, vents: 0, whaleFalls: false }, { empty: true });
  const mk = (size) => P.spawnCreature(Object.assign(randomGenome(P.rng), { size, diet: 1 }), { x: 400 + size * 30, y: 400 });
  const follow = (setup, on = true) => {
    const H = new SimHost(() => {});
    H.world = P;
    H.foodChain = on;
    const [first] = setup;
    H.select(first.id);
    H.selectedDetail();
    return H;
  };
  const a = mk(2), b = mk(4), c = mk(7), kin = P.spawnCreature(a.genome, { x: 700, y: 700 });
  kin.species = a.species;
  const H = follow([a]);
  P.die(a, 'eaten', b);
  const one = H.selectedDetail();
  P.die(b, 'eaten', c);
  const two = H.selectedDetail();
  check('the camera goes from the eaten to its eater, and on up the chain', one.id === b.id && one.heir === 'killer' && one.eaten[0] === a.species && two.id === c.id && two.eaten[0] === b.species);
  const d = mk(2), e = mk(4), f = mk(7), H2 = follow([d]);
  P.die(d, 'mobbed', e);
  P.die(e, 'attacked', f);
  const skip = H2.selectedDetail();
  check('an eater that was itself eaten meanwhile is passed over, but counted', skip.id === f.id && skip.eaten.length === 2);
  const g = mk(2), h = mk(5), H3 = follow([g]);
  P.die(g, 'eaten', h);
  P.die(h, 'old age');
  const heirs = H3.selectedDetail();
  check('if the eater is gone too, it is a child or kin', !heirs || heirs.gone || heirs.heir !== 'killer');
  const H4 = follow([kin], false), kin2 = P.spawnCreature(a.genome, { x: 500, y: 700 });
  kin2.species = kin.species;
  P.die(kin, 'eaten', c);
  const off = H4.selectedDetail();
  check('switched off, it stays with the family', off.heir === 'kin' && off.id !== c.id && !off.eaten);
  const H5 = new SimHost(() => {}), late = P.spawnCreature(a.genome, { x: 520, y: 700 });
  late.species = kin2.species;
  H5.world = P;
  P.die(late, 'cold');
  P.creatures = P.creatures.filter((x) => x.alive);
  H5.select(late.id, 7, late.species);
  const near = H5.selectedDetail();
  check('chosen just as it died: one of its kind is followed instead', !near.gone && near.heir === 'kin' && H5.selN === 7);
}
});

part('gifts', () => {
// 25d. rare inborn powers
{
  const still = (g) => (g.w.fill(0), (g.w[outputBiasIndex(OUT.thrust)] = -5), (g.w[outputBiasIndex(OUT.bite)] = 5), Object.assign(g, { tox: 1, sexual: 0, sense: 140 }));
  const sea = (seed) => basin(seed, { environment: false, minPop: 0, vents: 0, whaleFalls: false, satiety: 2, strikeSure: 1, confusion: false }, { empty: true });
  const pair = (seed, gift, hunterGift = 0, gap = 20, sizes = [7, 5]) => {
    const P = sea(seed);
    const hunter = P.spawnCreature(still(Object.assign(randomGenome(P.rng), { size: sizes[0], diet: 1, gift: hunterGift })), { x: 600, y: 600, angle: 0 });
    const prey = P.spawnCreature(still(Object.assign(randomGenome(P.rng), { size: sizes[1], diet: 0, gift })), { x: 600 + gap, y: 600, angle: 1.4 });
    hunter.energy = hunter.cap * 0.4;
    prey.energy = prey.cap * 0.8;
    return { P, hunter, prey };
  };
  const run = (n, seed, gift, hg, gap, sizes, ticks = 60) => {
    const out = { held: 0, first: null, n };
    for (let i = 0; i < n; i++) {
      const { P, hunter, prey } = pair(seed + i, gift, hg, gap, sizes);
      let held = false;
      for (let t = 0; t < ticks; t++) {
        P.step();
        if (prey.heldBy) held = true;
        if (hunter.fx.stun) out.stunned = (out.stunned || 0) + 1;
        if (hunter.fx.spook) out.spooked = (out.spooked || 0) + 1;
        if (prey.fx.stun && !out.first) out.first = 'numb';
      }
      if (held) out.held++;
    }
    return out;
  };
  const plain = run(24, 700, 0), bub = run(24, 700, GIFT.bubbles), sh = run(24, 700, GIFT.shock);
  check('a burst of bubbles startles a hunter about to strike', bub.spooked > 0 && bub.held < plain.held * 0.6, `caught ${bub.held}/24, without it ${plain.held}/24`);
  check('whoever bites a shocker is stunned and lets go', sh.stunned > 0 && sh.held < plain.held * 0.3, `caught ${sh.held}/24`);
  // camouflage: from how far is it seen?
  const { P, hunter, prey } = pair(740, GIFT.mask, 0, 45);
  P.terrain.habAt = () => 1; // sand
  hunter.genome.w[outputBiasIndex(OUT.bite)] = -5;
  P.step();
  P.step();
  const saw = hunter.seePrey === prey;
  for (let i = 0; i < 60; i++) P.step();
  check('camouflaged, a still creature drops out of sight', saw && prey.fx.mask === 1 && hunter.seePrey !== prey, `visibility ${prey.vis.toFixed(2)}`);
  // hunters
  const zap = run(8, 760, 0, GIFT.shock);
  check('a hunter with a shock numbs its prey before it lunges', zap.first === 'numb');
  const V = pair(770, 0, GIFT.venom, 48);
  for (let i = 0; i < 700 && !V.prey.fx.venom; i++) V.P.step(), (V.hunter.x = 600), (V.hunter.y = V.prey.y), (V.hunter.angle = 0), (V.prey.x = 648);
  const e0 = V.prey.fx.venom;
  check('venom is spat from a distance, and slows its prey', e0 > 0 && V.prey.alive && !V.prey.heldBy);
  const L = pair(780, 0, GIFT.lure, 70);
  L.prey.genome.w[outputBiasIndex(OUT.thrust)] = -5;
  L.hunter.genome.w[outputBiasIndex(OUT.bite)] = -5;
  const d0 = 70;
  for (let i = 0; i < 80; i++) L.P.step();
  check('a lure draws small prey nearer', Math.hypot(L.prey.x - L.hunter.x, L.prey.y - L.hunter.y) < d0 - 12, `from 70 to ${Math.hypot(L.prey.x - L.hunter.x, L.prey.y - L.hunter.y).toFixed(0)} px`);
  for (let i = 0; i < 120; i++) L.P.step();
  check('and loses its charm after a while', L.prey.fx.lureRest > L.P.tick);
  const jet = run(24, 840, GIFT.jet), tail = pair(860, GIFT.tail);
  check('a jet carries prey out of a strike', jet.held < 16, `caught ${jet.held}/24`);
  const had = tail.prey.energy, hungry = tail.hunter.gut;
  for (let i = 0; i < 60 && !tail.prey.fx.giftAt; i++) tail.P.step();
  check('a tail left in the jaws saves its owner', tail.prey.fx.giftAt > 0 && tail.prey.alive && !tail.prey.heldBy && tail.hunter.gut > hungry && tail.prey.energy < had && tail.hunter.gut - hungry < had - tail.prey.energy);
  const reach = (hg) => {
    const { P: Q, hunter: h, prey: q } = pair(870, 0, hg, 20);
    for (let i = 0; i < 40 && !(h.hunt && h.hunt.phase === 2); i++) Q.step();
    const x = q.x;
    Q.step();
    return q.x - x;
  };
  check('suction draws prey to the mouth', reach(GIFT.suction) < reach(0) - 0.5);
  const E = pair(880, GIFT.mask, GIFT.echo, 45);
  E.P.terrain.habAt = () => 1;
  E.hunter.genome.w[outputBiasIndex(OUT.bite)] = -5;
  for (let i = 0; i < 60; i++) E.P.step();
  check('echoes find the camouflaged', E.prey.fx.mask === 1 && E.hunter.seePrey === E.prey);
  const ink = run(24, 900, GIFT.ink), slime = run(24, 920, GIFT.slime), shell = run(24, 940, GIFT.shell), leap = run(24, 960, GIFT.leap), veil = run(24, 980, GIFT.sting, 0, 16);
  check('ink, slime, a shell, a leap and a stinging veil each save prey', [ink, slime, shell, leap, veil].every((r) => r.held < 16), `caught of 24: ${[ink, slime, shell, leap, veil].map((r) => r.held).join(', ')}`);
  const armoured = (hg) => {
    let n = 0;
    for (let i = 0; i < 24; i++) {
      const { P: Q, prey: q } = pair(1000 + i, 0, hg);
      Q.opts.strikeSure = 0.6;
      q.genome.armour = 1;
      for (let k = 0; k < 40 && !q.heldBy; k++) Q.step();
      if (q.heldBy) n++;
    }
    return n;
  };
  const a0 = armoured(0), a1 = armoured(GIFT.punch);
  check('a punch cracks armour', a1 > a0, `caught ${a1}/24, without it ${a0}/24`);
  const far = (hg) => run(16, 1040, 0, hg, 36).held;
  check('a spear lunge strikes from farther away', far(GIFT.spear) > far(0), `caught ${far(GIFT.spear)}/16, without it ${far(0)}/16`);
  // heredity, DNA, saves
  const G = sea(790), a = G.spawnCreature(Object.assign(randomGenome(G.rng), { gift: GIFT.venom, diet: 0.9 }), { x: 500, y: 500 });
  a.energy = a.cap;
  for (let i = 0; i < 9; i++) (a.energy = a.cap), G.reproduce(a);
  check('gifts are inherited and travel in DNA', G.creatures.at(-1).genome.gift === GIFT.venom && dnaToGenome(genomeToDNA(a.genome)).genome.gift === GIFT.venom);
  const odds = (diet) => {
    const Q = sea(800 + diet * 10), m = Q.spawnCreature(Object.assign(randomGenome(Q.rng), { diet }), { x: 500, y: 500 });
    let n = 0, apart = 0;
    for (let i = 0; i < 3000; i++) {
      m.energy = m.cap;
      Q.reproduce(m);
      const young = Q.creatures.splice(1), k = young[0];
      if (k.genome.gift) n++, young.length === 8 && young.every((y) => y.species === k.species && y.genome.gift === k.genome.gift) && k.species !== m.species && apart++;
    }
    return [n, apart];
  };
  const [g1, s1] = odds(0.1), [g2, s2] = odds(0.9);
  check('a gift is rare, commoner among hunters, and founds a species with a clutch', g1 > 4 && g1 < 40 && g2 > g1 && g2 < 140 && s1 === g1 && s2 === g2, `${g1} and ${g2} of 3000`);
  const born = (gift, diet) => {
    const g = Object.assign(randomGenome(mulberry32(77)), { gift, diet });
    g.w.fill(0);
    const before = g.w.slice();
    instil(g);
    return { g, p: probe(g), changed: g.w.some((x, i) => x !== before[i]) };
  };
  const pace = (gift, set) => {
    const { g } = born(gift, 0.8), inp = new Float32Array(N_IN), out = new Float32Array(N_OUT);
    inp[22] = 1;
    set?.(inp);
    think(g.w, inp, new Float32Array(N_HID), out);
    return out[OUT.thrust];
  };
  check('dolphins and squid keep together, octopuses keep apart', born(GIFT.echo, 0.8).p.align > 0.3 && born(GIFT.jet, 0).p.align > 0.3 && !(born(GIFT.ink, 0).p.align > 0.1));
  check('hunters turn to prey, shoals from threats', born(GIFT.spear, 0.9).p.hunt > 0.5 && born(GIFT.jet, 0).p.flee > 0.5 && born(GIFT.leap, 0).p.flee > 0.5);
  check('an anglerfish waits, a swordfish cruises, a flatfish freezes when hunted', pace(GIFT.lure) < -0.4 && pace(GIFT.spear) > 0.4 && pace(GIFT.mask, (i) => (i[13] = 0.8)) < pace(GIFT.mask) - 0.2);
  check('every gift has its nature, and other brains are left alone', Object.values(GIFT).every((k) => born(k, 0.8).changed) && !born(0, 0.8).changed);
  {
    // a pair of hunters may have gifted young too, and those are a species of their own
    const Q = sea(835), [m, f] = [0, 1].map((i) => Q.spawnCreature(Object.assign(randomGenome(mulberry32(5)), { diet: 0.4, sexual: 1 }), { x: 500 + i * 9, y: 500 }));
    f.species = m.species;
    let kin = null;
    for (let i = 0; i < 2000 && !kin; i++) {
      m.energy = f.energy = m.cap;
      Q.reproduce(m, f);
      if (Q.creatures.at(-1).genome.gift) kin = Q.creatures.at(-1);
      Q.creatures.length = 2;
    }
    check('pairs of hunters can found a gifted species', !!kin && kin.species !== m.species);
  }
  {
    // what the sea has already is not given again
    const Q = sea(830), m = Q.spawnCreature(Object.assign(randomGenome(Q.rng), { diet: 0.1 }), { x: 500, y: 500 }), got = [];
    for (let i = 0; i < 12000 && Q.creatures.length < 400; i++) {
      m.energy = m.cap;
      Q.reproduce(m);
      if (Q.creatures.at(-1).genome.gift) got.push(Q.creatures.at(-1).genome.gift);
      Q.creatures = Q.creatures.filter((c) => c === m || c.genome.gift);
    }
    check('every new gift is one the sea lacks', got.length >= 10 && new Set(got).size === got.length, `${got.length} gifts`);
  }
  const { P: R1 } = pair(810, GIFT.bubbles, GIFT.venom, 50);
  for (let i = 0; i < 150; i++) R1.step();
  const R2 = World.deserialize(JSON.parse(JSON.stringify(R1.serialize())));
  check('a gift in use is saved', R1.creatures.every((c, i) => { const d = R2.creatures[i]; return ['giftAt', 'stun', 'spook', 'venom', 'lureRest'].every((k) => (c.fx[k] > R1.tick || k !== 'giftAt' ? d.fx[k] === c.fx[k] : true)); }) && R1.creatures.some((c) => c.fx.giftAt > 0));
}
});

part('bodies', () => {
// 25b. the dead leave one body, eaten bite by bite by all who like meat
{
  const P = basin(320, { environment: false, minPop: 0, vents: 0, whaleFalls: false }, { empty: true });
  const g = randomGenome(P.rng);
  g.w.fill(0);
  Object.assign(g, { diet: 0, size: 6 });
  P.die(P.spawnCreature(g, { x: 400, y: 400 }), 'old age');
  const body = P.food[0];
  const only = P.food.length === 1 && body.t === 4 && body.e === Math.round(6 * 1.2) * 6;
  const eg = randomGenome(P.rng);
  eg.w.fill(0);
  eg.w[outputBiasIndex(OUT.thrust)] = -5;
  Object.assign(eg, { diet: 0.9, size: 3 });
  const one = P.spawnCreature(eg, { x: 394, y: 400, energy: 10 }), two = P.spawnCreature(eg, { x: 406, y: 400, energy: 10 });
  const left = [body.e];
  for (let i = 0; i < 40; i++) {
    P.step();
    left.push(body.e);
  }
  const bites = left.filter((e, i) => i && e < left[i - 1]).length;
  check('a body is eaten bite by bite, by several at once', only && bites >= 3 && one.snapKind === 3 && two.snapKind === 3 && one.gut > 0 && two.gut > 0 && body.e > 0, `${bites} bites, ${body.e.toFixed(0)} of ${body.e0} left`);
  const Q = World.deserialize(JSON.parse(JSON.stringify(P.serialize())));
  const L = basin(321, { environment: false, minPop: 0, vents: 0, whaleFalls: false }, { empty: true });
  L.die(L.spawnCreature(g, { x: 400, y: 400 }), 'old age');
  for (let i = 0; i < 1000; i++) L.step();
  const meat = L.food.reduce((a, f) => a + f.e, 0);
  check('a body nobody eats falls apart into scraps, with all its meat', L.food.length > 3 && L.food.every((f) => f.t === 2) && Math.abs(meat - 42) < 0.01, `${L.food.length} scraps, ${meat.toFixed(1)}`);
  check('bodies are saved', Q.food.length === 1 && Q.food[0].t === 4 && Q.food[0].species === body.species && Math.abs(Q.food[0].e - body.e) < 0.1);
}
});

part('defences', () => {
// 25. defences: puffed up, a prey is too big to swallow; pebbles can be carried
{
  const strike = (puff) => {
    const P = basin(77, { escape: false, confusion: false, environment: false, swarms: false }, { empty: true });
    const hg = randomGenome(P.rng);
    hg.w.fill(0);
    hg.w[outputBiasIndex(OUT.bite)] = 5;
    hg.diet = 0.9;
    hg.size = 4;
    const pg = randomGenome(P.rng);
    pg.w.fill(0);
    pg.w[outputBiasIndex(OUT.puff)] = puff ? 5 : -5;
    pg.diet = 0.05;
    pg.size = 3.4;
    P.spawnCreature(hg, { x: 400, y: 400, angle: 0 });
    const p = P.spawnCreature(pg, { x: 406, y: 400 });
    hunt(P, p);
    return p.alive ? 'alive' : p.cause;
  };
  const puffed = strike(true), plain = strike(false);
  check('puffed up, a prey is too big for a slightly bigger hunter to swallow', puffed !== 'eaten' && plain === 'eaten', `puffed up: ${puffed}, otherwise: ${plain}`);
  const Q = basin(81, { environment: false }, { empty: true });
  Q.pebbles = [{ x: 410, y: 400, r: 5, held: 0 }];
  Q.pebblesDirty = true;
  const pgn = randomGenome(Q.rng);
  pgn.w.fill(0);
  pgn.w[outputBiasIndex(OUT.carry)] = 5;
  pgn.size = 4;
  const c = Q.spawnCreature(pgn, { x: 400, y: 400, angle: 0 });
  for (let i = 0; i < 5; i++) Q.step();
  const carried = c.carrying === 0 && Q.pebbles[0].held === c.id;
  pgn.w[outputBiasIndex(OUT.carry)] = -5;
  for (let i = 0; i < 3; i++) Q.step();
  check('a creature can pick up a pebble, carry it and put it down', carried && c.carrying === -1 && Q.pebbles[0].held === 0);
}
});

part('keen eyes see a still creature in kelp that ordinary eyes miss', () => {
// 26. keen eyes see a still creature in kelp that ordinary eyes miss
{
  const look = (eyes) => {
    const K = basin(83, { environment: false }, { empty: true });
    K.kelp = [{ x: 500, y: 500, r: 100 }];
    K.fields.A.fill(20);
    const mk = (diet, size, x, y, e) => {
      const g = randomGenome(K.rng);
      g.diet = diet;
      g.size = size;
      g.sense = 150;
      g.eyes = e;
      return K.spawnCreature(g, { x, y });
    };
    const hunter = mk(0.8, 5, 500, 440, eyes);
    const prey = mk(0.1, 2.5, 500, 500, 0);
    K.step();
    return hunter.seePrey === prey;
  };
  check('keen eyes see a still creature in kelp that ordinary eyes miss', look(1) && !look(0));
}
});

part('the ocean', () => {
// 30. the ocean: an enclosed sea from the seed, with shores, crevices, currents, day and night, geysers and whale falls
{
  const O = new World(77, {}, { empty: true });
  const O2 = new World(77, {}, { empty: true });
  const O3 = new World(78, {}, { empty: true });
  const sum = (t) => { let h = 0; for (let i = 0; i < t.depth.length; i += 97) h = (h * 31 + Math.round(t.depth[i] * 1000)) | 0; return h; };
  check('the same name grows the same sea, another name another', sum(O.terrain) === sum(O2.terrain) && sum(O.terrain) !== sum(O3.terrain));
  check('the sea is bounded: nothing wraps', O.clampX(-50) === 1 && O.clampX(9999) === O.W - 1);
  let water = 0, land = 0;
  for (let i = 0; i < O.terrain.sdf.length; i += 7) (O.terrain.sdf[i] > 0 ? water++ : land++);
  check('mostly water, with coasts and islands', water / (water + land) > 0.65 && land / (water + land) > 0.1, `${Math.round((100 * water) / (water + land))}% water`);
  // a creature swimming at the shore cannot get onto it
  const T = O.terrain;
  let shore = null;
  for (let y = 300; y < 2400 && !shore; y += 37) for (let x = 300; x < 4500; x += 41) if (T.sdfAt(x, y) > 6 && T.sdfAt(x, y) < 14 && T.depthAt(x, y) < 0.15) { shore = { x, y }; break; }
  T.sdfGrad(shore.x, shore.y);
  const g0 = randomGenome(O.rng);
  g0.w.fill(0);
  g0.w[outputBiasIndex(OUT.thrust)] = 5;
  g0.size = 3;
  const swimmer = O.spawnCreature(g0, { x: shore.x, y: shore.y, angle: Math.atan2(-T.gy, -T.gx), energy: 60 });
  let minGap = Infinity;
  for (let i = 0; i < 120; i++) {
    O.step();
    minGap = Math.min(minGap, T.sdfAt(swimmer.x, swimmer.y) - swimmer.radius);
  }
  check('rock and shore are solid: a creature swimming at them stays in the water', minGap > -1.5, `closest ${minGap.toFixed(2)} px`);
  // crevices are narrow: only small bodies fit
  const crev = [];
  for (let i = 0; i < T.encl.length; i++) if (T.encl[i] >= 0.38 * 255 && T.sdf[i] > 0) crev.push(T.sdf[i]);
  crev.sort((a, b) => a - b);
  check('crevices between the rocks are narrow (small bodies only)', crev.length > 200 && crev[crev.length >> 1] < 9, `${crev.length} crevice cells, median gap ${crev[crev.length >> 1]?.toFixed(1)} px`);
  // day and night
  O.tick = Math.round(O.opts.dayLength * 0.25);
  const noon = O.daylight();
  O.tick = Math.round(O.opts.dayLength * 0.75);
  const midnight = O.daylight();
  O.light = midnight;
  const seeNight = O.sightAt(shore.x, shore.y);
  O.light = noon;
  const seeDay = O.sightAt(shore.x, shore.y);
  check('day and night: sunlight, and eyes see less in the dark', noon > 0.95 && midnight < 0.05 && seeNight < seeDay * 0.8, `noon ${noon.toFixed(2)}, midnight ${midnight.toFixed(2)}`);
  // the currents pile nothing up (divergence-free)
  O.flow.update(0);
  let div = 0, mag = 0, n = 0;
  for (let y = 400; y < 2300; y += 53) for (let x = 400; x < 4400; x += 61) {
    if (T.sdfAt(x, y) < 300) continue;
    O.flow.at(x + 20, y); const ux = O.flow.fx; O.flow.at(x - 20, y); const ux0 = O.flow.fx;
    O.flow.at(x, y + 20); const vy = O.flow.fy; O.flow.at(x, y - 20); const vy0 = O.flow.fy;
    O.flow.at(x, y); mag += Math.hypot(O.flow.fx, O.flow.fy);
    div += Math.abs(ux - ux0 + vy - vy0) / 40;
    n++;
  }
  check('currents are divergence-free (no sinks where plankton piles up)', n > 50 && div / n < (mag / n) * 0.02, `|div| ${(div / n).toExponential(1)} vs speed ${(mag / n).toFixed(3)}`);
  // a geyser erupts: it throws creatures outward and leaves nutrients
  const G = new World(79);
  const gy = G.geysers[0];
  gy.next = G.tick + 1;
  const g1 = randomGenome(G.rng);
  g1.w.fill(0);
  const near = G.spawnCreature(g1, { x: gy.x + 60, y: gy.y, energy: 50 });
  const d0 = Math.hypot(near.x - gy.x, near.y - gy.y);
  for (let i = 0; i < 40; i++) G.step();
  const d1 = near.alive ? Math.hypot(near.x - gy.x, near.y - gy.y) : Infinity;
  G.rebuildSources();
  check('a geyser erupts: its blast throws creatures outward and nutrients pour out', d1 > d0 + 10 && !!gy.fed && G.fields.feed[G.fields.index(gy.x, gy.y)] > G.fields.coast[G.fields.index(gy.x, gy.y)] * 1.5, `pushed ${(d1 - d0).toFixed(0)} px`);
  // a whale falls and feeds scavengers with meat
  G.nextWhale = G.tick;
  G.maybeWhaleFall();
  const wh = G.whales[G.whales.length - 1];
  const meatNear = () => G.food.filter((f) => f.alive && f.t === 2 && Math.hypot(f.x - wh.x, f.y - wh.y) < wh.len).length;
  const meatBefore = meatNear();
  for (let i = 0; i < 300; i++) G.step();
  check('a whale fall leaks meat for scavengers', !!wh && meatNear() > meatBefore + 30, `${meatNear() - meatBefore} meat pellets near it`);
  // an ocean world saves and restores, shores and all
  for (let i = 0; i < 200; i++) G.step();
  const back = World.deserialize(JSON.parse(JSON.stringify(G.serialize())));
  check('an ocean world saves and restores (its sea, geysers and whale falls)', sum(back.terrain) === sum(G.terrain) && back.geysers.length === G.geysers.length && back.whales.length === G.whales.length && back.creatures.length === G.creatures.length);
  // the ocean senses start silent in a brain from before them
  const old = new Float32Array(66 * 10 + 11 * N_OUT).map((_, i) => (i % 7) - 3);
  const mw = migrateWeights(old);
  let silent = true;
  for (let h = 0; h < N_HID; h++) for (let i = 66; i < N_IN; i++) if (mw[h * N_IN + i] !== 0) silent = false;
  // and the six new hidden neurons start silent: nothing in, nothing out
  for (let h = 10; h < N_HID; h++) {
    for (let i = 0; i < N_IN; i++) if (mw[h * N_IN + i] !== 0) silent = false;
    for (let o = 0; o < N_OUT; o++) if (mw[outputBiasIndex(o) + 1 + h] !== 0) silent = false;
  }
  check('brains from before the ocean and the bigger brain keep their behaviour (new senses and neurons start silent)', N_IN === 72 && N_HID === 16 && silent);
}
});

part('the living water', () => {
// 31. the living water
{
  // the budget balances: whatever the layers hold came from somewhere
  const F = new World(91, CROWD);
  const start = F.fields.totals().all - F.fields.gained + F.fields.lost;
  for (let i = 0; i < 4000; i++) F.step();
  F.feed(1500, 900, 40);
  F.cull(1500, 900, 200);
  const t = F.fields.totals();
  check('the budget of the living water balances', Math.abs(t.all - F.fields.gained + F.fields.lost - start) / t.all < 1e-4 && t.P > 0 && t.A > 0 && t.D > 0 && t.N > 0, `plankton ${t.P.toFixed(0)}, algae ${t.A.toFixed(0)}, detritus ${t.D.toFixed(0)}, nutrients ${t.N.toFixed(0)}`);

  // an overgrazed bed grows back however much food stands uneaten elsewhere
  const R = new World(92, {}, { empty: true });
  const f = R.fields;
  for (let k = 0; k < f.n; k++) if (f.water[k]) (f.A[k] = f.capA[k]), (f.P[k] = 10);
  // (the richest cells all over the sea: any one of them may have a grazer on it at the end)
  const beds = Array.from({ length: f.n }, (_, k) => k).sort((a, b) => f.capA[b] - f.capA[a]).slice(0, 60);
  for (const k of beds) f.A[k] = 0;
  for (let i = 0; i < 12000; i++) R.step();
  const grown = beds.reduce((a, k) => a + f.A[k] / f.capA[k], 0) / beds.length;
  check('overgrazed beds grow back while the rest of the sea is full', grown > 0.25, `0 -> ${(100 * grown).toFixed(0)}% of what they hold`);

  // each mouth does best on its own food
  const meal = (mouth, layer) => {
    const M = basin(93, { environment: false, vents: 0 }, { empty: true });
    for (const L of ['P', 'A', 'D']) M.fields[L].fill(L === layer ? 12 : 0);
    const g = randomGenome(M.rng);
    Object.assign(g, { mouth, diet: 0, size: 3.4 });
    g.w.fill(0);
    g.w[outputBiasIndex(OUT.thrust)] = 0.5;
    const c = M.spawnCreature(g, { x: 800, y: 700, energy: 20 });
    for (let i = 0; i < 60; i++) M.step();
    return c.eaten;
  };
  const won = [['P', 0.1], ['A', 0.5], ['D', 0.9]].every(([layer, own]) => [0.1, 0.5, 0.9].every((m) => m === own || meal(m, layer) < meal(own, layer) * 0.5));
  // a jack of two trades is worse at each than the specialists are
  const between = meal(0.3, 'P') < meal(0.1, 'P') * 0.6 && meal(0.3, 'A') < meal(0.5, 'A') * 0.6;
  check('each mouth does best on its own food; between two it is worse at both', won && between);

  // a gut digests over time, and a full one stops the killing
  {
    const H = basin(95, { escape: false, environment: false }, { empty: true });
    const hg = randomGenome(H.rng);
    hg.w.fill(0);
    hg.w[outputBiasIndex(OUT.bite)] = 5;
    Object.assign(hg, { diet: 1, size: 6 });
    const pg = { ...randomGenome(H.rng), diet: 0, size: 4 };
    const h = H.spawnCreature(hg, { x: 400, y: 400, energy: 60, angle: 0 });
    const a = H.spawnCreature(pg, { x: 404, y: 400 }), b = H.spawnCreature(pg, { x: 396, y: 400 });
    for (let i = 0; i < HUNT_TICKS && a.alive && b.alive; i++) H.step();
    const full = h.gut, e1 = h.energy, spared = a.alive !== b.alive;
    for (let i = 0; i < 10; i++) H.step();
    check('a gut digests a meal over time; a full one stops the killing', full > 20 && spared && h.gut < full - 3 && h.gut > 0 && h.energy > e1 + 3, `gut ${full.toFixed(0)} -> ${h.gut.toFixed(0)}, reserves ${e1.toFixed(0)} -> ${h.energy.toFixed(0)}`);
  }

  // plankton the water cannot hold dies back
  const P = basin(94, {}, { empty: true });
  const k = P.fields.index(1200, 700);
  for (let i = 0; i < 200; i++) P.feed(1200, 700, 12);
  const piled = P.fields.P[k];
  for (let i = 0; i < 3000; i++) P.step();
  check('sprinkled plankton nobody eats dies back', piled > 100 && P.fields.P[k] < 30, `${piled.toFixed(0)} -> ${P.fields.P[k].toFixed(1)}`);

  // saves from other rules are refused, not misread
  let refused = false;
  try {
    World.deserialize({ ...F.serialize(), v: 5 });
  } catch {
    refused = true;
  }
  check('saves from the old rules are refused', refused);
  const g = randomGenome(mulberry32(6));
  g.mouth = 0.83;
  check('DNA carries the mouth', Math.abs(dnaToGenome(genomeToDNA(g, null)).genome.mouth - 0.83) < 1e-3);
  check('a plague weakens rather than kills', F.opts.plagueDrain * 700 < 0.4);
}
});

const only = process.argv.indexOf('--part');
if (only > 0) {
  parts[Number(process.argv[only + 1])].fn();
  process.exit(failed ? 1 : 0);
}
const wanted = process.argv[2];
const queue = parts.map((p, i) => i).filter((i) => !wanted || parts[i].name.includes(wanted));
let bad = 0;
const work = async () => {
  for (let i; (i = queue.shift()) !== undefined; ) {
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--part', i]);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const code = await new Promise((ok) => p.on('close', ok));
    if (code) bad++;
    console.log(`# ${parts[i].name}\n${out.trimEnd()}`);
  }
};
await Promise.all(Array.from({ length: Math.min(8, Math.max(1, os.cpus().length >> 1)) }, work));
console.log(bad ? `\n${bad} part(s) failed` : '\nall feature checks passed');
process.exit(bad ? 1 : 0);
