// Feature tests: persistence, determinism after load, DNA codes, interventions.
// Usage: node test/features.mjs
import { World, genomeToDNA, dnaToGenome } from '../src/sim.js';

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
check('DNA round trip preserves weights', back.genome.w.every((v, i) => v === c.genome.w[i]));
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
const killed = w.cull(500, 500, 80);
check('meteor kills the invaders at ground zero', killed >= 8 && w.species.get(sp.id).extinct !== null, `${killed} killed`);
for (let i = 0; i < 500; i++) w.step();
check('world survives the meteor', w.creatures.length > 20);

// 6. tree of life stays connected after pruning
let orphans = 0;
for (const s of w.species.values()) if (s.parent !== null && !w.species.has(s.parent)) orphans++;
check('no dangling parent links in the tree', orphans === 0, `${orphans} orphans`);

console.log(failed ? `\n${failed} check(s) failed` : '\nall feature checks passed');
process.exit(failed ? 1 : 0);
