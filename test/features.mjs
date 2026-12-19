// Feature tests: persistence, determinism after load, DNA codes, interventions.
// Usage: node test/features.mjs
import { World, genomeToDNA, dnaToGenome } from '../src/sim.js';
import { think, migrateWeights, N_IN, N_HID, N_OUT, OUT, V2_INPUTS } from '../src/brain.js';

let failed = 0;
const check = (name, cond, info = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  — ' + info : ''}`);
  if (!cond) failed++;
};

const w = new World(1234);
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

// 8. reefs: watertight, and saved with the world
{
  const r = new World(77);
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

// 7. legacy brains (v1: 20 inputs, v2: 23 inputs, both 5 outputs; v3: 35 inputs, 9 outputs)
// migrate with identical behaviour
for (const [L_IN, L_OUT, map, label] of [
  [20, 5, (i) => (i < 14 ? i : i + 3), 'v1'],
  [23, 5, (i) => i, 'v2'],
  [35, 9, (i) => i, 'v3'],
  [41, 9, (i) => i, 'v3 env'],
  [42, 9, (i) => i, 'v3 bloom'],
]) {
  const legacy = new Float32Array(L_IN * N_HID + (N_HID + 1) * L_OUT).map(() => Math.random() * 2 - 1);
  const legacyThink = (w, input, out) => {
    const hid = new Float32Array(N_HID);
    let k = 0;
    for (let h = 0; h < N_HID; h++) {
      let s = 0;
      for (let i = 0; i < L_IN; i++) s += input[i] * w[k++];
      hid[h] = Math.tanh(s);
    }
    for (let o = 0; o < L_OUT; o++) {
      let s = w[k++];
      for (let h = 0; h < N_HID; h++) s += hid[h] * w[k++];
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
    // new choices start in today's position: bite and mate on, give and clean off
    if (L_OUT < N_OUT && !(no[OUT.bite] > 0 && no[OUT.mate] > 0 && no[OUT.give] < 0 && no[OUT.clean] < 0)) choicesOk = false;
  }
  check(`${label} brains migrate with identical behaviour`, maxErr < 1e-6 && choicesOk, `max error ${maxErr.toExponential(1)}`);
}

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

// 11. learning brains rewire during life, and resume exactly after save/load
{
  const L = new World(21);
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

// 12. growing up: the young are born small, grow, and only the grown breed
{
  const g = new World(31);
  for (let i = 0; i < 6000; i++) g.step();
  const young = g.creatures.filter((c) => c.size < c.genome.size * 0.98);
  const grown = g.creatures.filter((c) => c.size >= c.genome.size * 0.98);
  check('the young are born small and grow up', young.length > 0 && grown.length > 0 && young.every((c) => c.children === 0), `${young.length} young, ${grown.length} grown`);
}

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

console.log(failed ? `\n${failed} check(s) failed` : '\nall feature checks passed');
process.exit(failed ? 1 : 0);
