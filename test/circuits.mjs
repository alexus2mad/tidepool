import assert from 'node:assert/strict';
import { growUnit, inheritUnits, decodeUnits, encodeUnits, MAX_UNITS } from '../src/circuits.js';
import { World, OCEAN, cloneGenome, crossover, mutate, firstCellGenome, physiology, geneticDistance, genomeToDNA, dnaToGenome } from '../src/sim.js';
import { N_HID, N_IN, N_OUT, OUT, IN, think, outputBiasIndex, transposeInputs, RETAIN } from '../src/brain.js';
import { Trial } from '../src/trial.js';
import { mulberry32 } from '../src/rng.js';
import { probe } from '../src/probe.js';

const plain = firstCellGenome(mulberry32(2));
const reference = { ...OCEAN, circuits: 0, exploration: undefined, context: 0 };
// A strictly neutral extra draw cannot reroll any ordinary trait.
for (let seed = 1; seed <= 25; seed++) {
  const r1 = mulberry32(seed), r2 = mulberry32(seed);
  const parent = cloneGenome(plain);
  parent.explore = 0.25;
  const a = mutate(plain, r1, 1, reference);
  const b = mutate(parent, r2, 1, { ...reference, exploration: 0.25, circuits: 1 }, mulberry32(seed * 3));
  assert.ok(b.extra);
  b.explore = b.extra = undefined;
  assert.deepEqual(a, b);
  assert.equal(r1.getState(), r2.getState());
  growUnit(parent, mulberry32(seed + 1));
  const c = crossover(a, plain, r1);
  const d = crossover(a, parent, r2, 'blocks', mulberry32(seed * 3));
  d.explore = d.extra = undefined;
  assert.deepEqual(c, d);
  assert.equal(r1.getState(), r2.getState());
}
// A source can only copy its own existing path. Neither its polarity nor
// the meaning of that particular output changes the selection odds.
let grafts = 0;
const wired = cloneGenome(plain);
wired.w.fill(0);
for (let h = 0; h < N_HID; h++) wired.w[outputBiasIndex(h % N_OUT) + 1 + h] = h % 2 ? -1 : 1;
for (let i = 1; i <= 1000; i++) {
  const g1 = cloneGenome(wired), g2 = cloneGenome(wired), silent = cloneGenome(wired);
  silent.w.fill(0);
  growUnit(g1, mulberry32(i), 'mixed', true);
  growUnit(g2, mulberry32(i));
  growUnit(silent, mulberry32(i), 'mixed', true);
  assert.deepEqual(silent.extra, g2.extra);
  const unit = g1.extra[0];
  grafts += +(unit.out === unit.a % N_OUT);
  assert.ok(unit.out >= 0 && unit.out < N_OUT);
  assert.deepEqual({ ...unit, out: g2.extra[0].out }, g2.extra[0]);
}
assert.ok(grafts > 750 && grafts < 880, grafts);
const rng = mulberry32(12);
const fresh = () => new Float32Array(N_HID + MAX_UNITS);
const x = new Float32Array(N_IN), out = new Float32Array(N_OUT);
x[IN.bias] = 1;
x[IN.food] = 0.25;
const run = (g, h = fresh()) => {
  think(g.w, x, h, out, g.leak, transposeInputs(g.w), g.extra);
  return out.slice();
};
const baseline = run(plain);
// Exercise disconnected rows, dense DNA, old rectangular transposes,
// zeroed interventions and the optional layer against the scalar path.
for (const density of [0, 0.01, 0.1, 1]) {
  const genome = cloneGenome(plain);
  growUnit(genome, rng, 'both');
  genome.w = genome.w.map(() => rng() < density ? rng() * 4 - 2 : 0);
  const scalar = fresh(), fast = fresh(), old = fresh();
  const expected = new Float32Array(N_OUT), actual = new Float32Array(N_OUT);
  const packed = transposeInputs(genome.w), dense = transposeInputs(genome.w, new Float32Array(N_IN * N_HID));
  for (let t = 0; t < 40; t++) {
    const input = x.map(() => rng() < 0.3 ? 0 : rng() * 2 - 1);
    if (t > 19) {
      packed.fill(0, IN.kinHead * N_HID, (IN.kinHead + 2) * N_HID);
      input[IN.kinHead] = input[IN.kinHead + 1] = 0;
    }
    think(genome.w, input, scalar, expected, genome.leak, null, genome.extra);
    think(genome.w, input, old, actual, genome.leak, dense, genome.extra);
    assert.deepEqual(actual, expected);
    assert.deepEqual(old, scalar);
    if (t > 19) input[IN.kinHead] = input[IN.kinHead + 1] = 0.75;
    think(genome.w, input, fast, actual, genome.leak, packed, genome.extra);
    assert.deepEqual(actual, expected);
    assert.deepEqual(fast, scalar);
  }
}
const g = cloneGenome(plain);
const h = fresh();
growUnit(g, rng);
const e = g.extra[0];
Object.assign(e, { a: 0, b: 1, u: 1.3, v: -0.7, bias: 0.1, out: OUT.turn, weight: 0, curve: true, slow: true });
assert.deepEqual(run(g, h), baseline);
assert.equal(geneticDistance(plain, g), 0);
assert.ok(physiology(g).basal > physiology(plain).basal);
const target = Math.tanh(h[0] * e.u + h[1] * e.v + e.bias);
assert.ok(Math.abs(h[N_HID] - (1 - RETAIN) * target) < 1e-6);
e.weight = 0.8;
const next = run(g, h);
const intact = new Trial(g, 81), silent = new Trial(g, 81, { mute: 'layer' });
const rapid = new Trial(g, 81, { mute: 'slow' });
for (let i = 0; i < intact.prey.length; i++) {
  const a = intact.prey[i], b = silent.prey[i], d = rapid.prey[i];
  assert.equal(a.basal, b.basal);
  assert.equal(a.basal, d.basal);
  assert.equal(a.x, b.x);
  assert.equal(a.angle, d.angle);
  assert.equal(b.genome.extra[0].weight, 0);
  assert.equal(d.genome.extra[0].weight, e.weight);
  assert.equal(d.genome.extra[0].slow, false);
  assert.equal(a.genome.extra[0].slow, true);
}
for (const t of [intact, silent, rapid]) t.step();
assert.ok(intact.prey.some((a, i) => a.turn !== silent.prey[i].turn));
assert.ok(intact.prey.some((a, i) => a.turn !== rapid.prey[i].turn));
assert.equal(e.weight, 0.8);
assert.equal(e.slow, true);
assert.notEqual(next[0], baseline[0]);
assert.deepEqual(next.slice(1), baseline.slice(1));
assert.ok(Math.abs(h[N_HID] - (1 - RETAIN ** 2) * target) < 1e-6);
assert.ok(Math.abs(next[0] - Math.tanh(Math.atanh(baseline[0]) + e.weight * h[N_HID])) < 1e-6);
assert.deepEqual(run(plain), baseline); // no leaked contributions
// Take out the founder's already saturated steering connection so the
// bounded probe can distinguish the two responses.
const probeG = cloneGenome(g), probeControl = cloneGenome(plain);
probeG.w[outputBiasIndex(OUT.turn) + 1] = probeControl.w[outputBiasIndex(OUT.turn) + 1] = 0;
assert.ok(probe(probeG).forage > probe(probeControl).forage + 0.5);
assert.deepEqual(probe(cloneGenome(plain)), probe(plain));

for (const mode of ['linear', 'depth', 'memory', 'both', 'mixed']) {
  const candidate = cloneGenome(plain);
  for (let n = 0; n < 10; n++) growUnit(candidate, rng, mode);
  assert.equal(candidate.extra.length, MAX_UNITS);
  assert.equal(new Set(candidate.extra.map(e => e.slot)).size, MAX_UNITS);
  for (const unit of candidate.extra) {
    assert.notEqual(unit.a, unit.b);
    if (mode !== 'mixed') {
      assert.equal(unit.curve, ['depth', 'both'].includes(mode));
      assert.equal(unit.slow, ['memory', 'both'].includes(mode));
    }
  }
  assert.deepEqual(dnaToGenome(genomeToDNA(candidate)).genome.extra, candidate.extra);
  assert.ok(run(candidate).every(Number.isFinite));
}
const old = dnaToGenome(genomeToDNA(plain)).genome;
assert.equal(old.extra, undefined);
const rows = encodeUnits(g.extra);
for (const [column, value] of [[0, 4], [1, 16], [2, 0], [3, Infinity], [5, NaN], [6, -1], [7, 20], [8, 2]]) {
  const copy = structuredClone(rows);
  copy[0][column] = value;
  assert.throws(() => decodeUnits(copy));
}
assert.throws(() => decodeUnits([...rows, ...rows]));
const clone = cloneGenome(g);
clone.extra[0].weight = -1;
assert.equal(e.weight, 0.8);
assert.equal(inheritUnits(undefined, undefined, rng), undefined);
const a = new Set();
for (let i = 0; i < 50; i++) {
  const child = crossover(g, plain, rng);
  a.add(!!child.extra);
  if (child.extra) {
    assert.deepEqual(child.extra[0], e);
    assert.notEqual(child.extra[0], e);
  }
}
assert.equal(a.size, 2);
let line = plain, lost = false, appeared = false;
for (let i = 0; i < 750; i++) {
  const before = line.extra?.length || 0;
  line = mutate(line, rng, 1, { circuits: 0.06 });
  appeared ||= !!line.extra;
  lost ||= (line.extra?.length || 0) < before;
  assert.ok((line.extra?.length || 0) <= MAX_UNITS);
  assert.deepEqual(decodeUnits(encodeUnits(line.extra)), line.extra);
}
assert.ok(appeared && lost);

const options = { ...OCEAN, circuits: 0.06, exploration: 0.15, credit: 10 };
const w = new World(42, options);
assert.equal(w.firstCell.extra, undefined);
const donor = cloneGenome(g);
donor.learn = 0.15;
const c = w.spawnCreature(donor, { x: w.creatures[0].x, y: w.creatures[0].y });
for (let i = 0; i < 10; i++) w.step();
assert.equal(c.hid.length, N_HID + 1);
const save = JSON.stringify(w.serialize());
const r = World.deserialize(JSON.parse(save));
const restored = r.creatures.find(o => o.id === c.id);
assert.deepEqual(restored.genome.extra, c.genome.extra);
assert.deepEqual(c.hid, restored.hid);
assert.deepEqual(c.out.slice(2, 4), restored.out.slice(2, 4));
assert.equal(restored.rAvg, c.rAvg);
const again = World.deserialize(JSON.parse(save));
for (let i = 0; i < 200; i++) { r.step(); again.step(); }
assert.ok(JSON.stringify(r.serialize()) === JSON.stringify(again.serialize()));
console.log('Circuits passed. Original path, delayed state, null, mixed inheritance, birth, loss, probes, DNA and replay.');
