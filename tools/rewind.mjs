// node tools/rewind.mjs 7 12000 [--frames] [--jitter] [--mature]
// --mature waits past tick 20000 and requires four members aged over 150.
// Observe the first ungifted travelling group, then replay the whole sea
// from the same origin. Mute ONLY those animals' movement sense 110 ticks
// before detection. No genome, inherited weight or random draw is edited.
import os from 'node:os';
import assert from 'node:assert/strict';
import { World } from '../src/sim.js';
import { SchoolMeter, SCHOOL_DEFAULTS } from '../src/schools.js';
import { IN, N_HID } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';

const seed = Number(process.argv[2] ?? 7), limit = Number(process.argv[3] ?? 12000);
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(limit) || limit < 1) throw Error('Expected a seed and positive tick count');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const {window: length, every} = SCHOOL_DEFAULTS;
const lead = (length - 1) * every, after = 180;
const saveFrames = process.argv.includes('--frames');
const mature = process.argv.includes('--mature');
const eligible = c => c.gen > 0 && !c.genome.gift;
const pose = c => [c.id, c.x, c.y, c.angle, c.vx, c.vy, c.size, +!!c.heldBy];
const rounded = row => row.map(n => Math.round(n * 100) / 100);

function observe() {
  const w = new World(seed), meter = new SchoolMeter(), history = [];
  for (let t = 1; t <= limit; t++) {
    w.step();
    if (mature && t <= 20000 - lead) continue;
    history.push(w.creatures.map(pose));
    if (history.length > lead + 1) history.shift();
    if (w.tick % every) continue;
    meter.sample(w);
    if (!meter.members.length || (mature && t <= 20000)) continue;
    const group = w.creatures.filter(c => meter.members.includes(c.id));
    if (!group.every(eligible)) continue;
    if (mature && group.filter(c => c.age > 150).length < 4) continue;
    const members = group.map(c => ({id:c.id, species:c.species, gen:c.gen, age:c.age, parent:c.parentId}));
    const ids = new Set(meter.members);
    // Use established individuals only, so IDs still refer to the same
    // animals when the replay intervention begins.
    const cohort = rows => rows.filter(row => ids.has(row[0]));
    const initial = cohort(history[0]);
    if (initial.length !== members.length) continue;
    const frames = history.map(cohort);
    for (let j = 1; j <= after; j++) {
      w.step();
      frames.push(cohort(w.creatures.map(pose)));
    }
    return { t, members, frames };
  }
}

function rewind({t, members, frames}) {
  const w = new World(seed), ids = new Set(members.map(m => m.id));
  for (let j = 0; j < t - lead; j++) w.step();
  const group = w.creatures.filter(c => ids.has(c.id));
  assert.deepEqual(group.map(pose), frames[0], 'starts must match exactly');
  return { w, group };
}

// The normal save format rounds weights. Fork this short experiment in
// memory instead, keeping network precision, object identity and RNG state.
function fork(value, seen = new Map()) {
  if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return value;
  if (seen.has(value)) return seen.get(value);
  let out;
  if (typeof value === 'function') out = mulberry32(value.getState());
  else if (ArrayBuffer.isView(value)) out = value.slice();
  else if (value instanceof Map) out = new Map();
  else if (value instanceof Set) out = new Set();
  else out = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value));
  seen.set(value, out);
  if (value instanceof Map) for (const [k, v] of value) out.set(fork(k, seen), fork(v, seen));
  else if (value instanceof Set) for (const v of value) out.add(fork(v, seen));
  else if (typeof value === 'object' && !ArrayBuffer.isView(value)) {
    // Terrain noise is a read-only lookup over a fixed permutation.
    for (const k of Object.keys(value)) out[k] = k === 'noise' ? value[k] : fork(value[k], seen);
  }
  return out;
}

function replay({w, group}, mute, angles = []) {
  for (const [i, a] of angles.entries()) {
    const c = group[i], {vx, vy} = c;
    c.angle += a;
    c.hx = Math.cos(c.angle);
    c.hy = Math.sin(c.angle);
    c.vx = vx * Math.cos(a) - vy * Math.sin(a);
    c.vy = vy * Math.cos(a) + vx * Math.sin(a);
  }
  // Think reads this per-creature transpose. Learning changes output
  // weights only. Neither the genome nor any newborn carries the edit.
  if (mute) for (const c of group) c.wT.fill(0, IN.kinHead * N_HID, (IN.kinHead + 2) * N_HID);
  const rows = [group.map(pose)];
  for (let j = 1; j <= lead + after; j++) {
    w.step();
    rows.push(group.filter(c => c.alive).map(pose));
  }
  return rows;
}

// Analyse just this cohort in both recordings. A different group's
// becoming the largest elsewhere cannot count as losing this one.
function score(frames, record = saveFrames) {
  const meter = new SchoolMeter(), seen = [];
  for (let i = 0; i < frames.length; i += every) {
    const creatures = frames[i].map(([id,x,y,,vx,vy,,heldBy]) => ({id,x,y,vx,vy,heldBy,genome:{diet:0}}));
    meter.sample({ tick:i, creatures });
    if (meter.members.length) seen.push(i - lead);
  }
  return { samples:seen.length, atDetection:seen.includes(0), free:frames.at(-1).filter(r => !r[7]).length,
    ...(record ? {seen, frames:frames.map(rows => rows.map(rounded))} : {}) };
}

const event = observe();
const result = { seed, limit, mature, lead, after, detection:event?.t ?? null };
if (event) {
  const start = rewind(event);
  result.members = event.members;
  result.intact = score(event.frames);
  if (process.argv.includes('--jitter')) {
    assert.deepEqual(replay(fork(start), false), event.frames, 'fork must reproduce every pose exactly');
    const rng = mulberry32(seed ^ 0x781a2);
    result.jitter = Array.from({length:8}, () => {
      // A different small rotation for each individual, identical in both arms.
      const angles = start.group.map(() => 0.03 * (2 * rng() - 1));
      return [false, true].map(mute => score(replay(fork(start), mute, angles), false));
    });
  }
  result.muted = score(replay(start, true));
}
console.log(JSON.stringify(result));
