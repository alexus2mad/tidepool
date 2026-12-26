// Open-ocean evolution invariants. No particular mutation ever has to win.
import assert from 'node:assert/strict';
import { World, SCENARIOS, OCEAN, GIFT, cloneGenome, mutate, wakeCover, swimmingLoad, visualOverlap } from '../src/sim.js';
import { IN, OUT, N_IN, N_OUT, N_HID, think, outputBiasIndex, mirrorPair } from '../src/brain.js';
import { SimHost } from '../src/host.js';
import { mulberry32 } from '../src/rng.js';
import { probe } from '../src/probe.js';
import { instil } from '../src/nature.js';
import { startEncounter } from '../src/trial.js';

const ocean = new World(7);
assert.deepEqual(OCEAN, SCENARIOS.open.opts);
assert.equal(ocean.creatures.length, 1);
const founder = ocean.firstCell;
const noSteering = (g) => {
  for (const name of ['school', 'align', 'flee', 'bolt']) assert.ok(probe(g)[name] === 0, name);
};
noSteering(founder);
for (const gift of Object.values(GIFT)) {
  const g = cloneGenome(founder);
  g.gift = gift;
  instil(g, true);
  noSteering(g);
}
assert.deepEqual(mutate(founder, mulberry32(3), 0, OCEAN).w, founder.w);
assert.ok(probe(founder).forage > 0.5);

// With the same random stream the trait step changes the body only.
const mild = mutate(founder, mulberry32(77), 1, { ...OCEAN, traitScale: 1 });
const wide = mutate(founder, mulberry32(77), 1, { ...OCEAN, traitScale: 2 });
assert.deepEqual(mild.w, wide.w);
assert.deepEqual(mild.leak, wide.leak);
assert.notEqual(mild.sense, wide.sense);
assert.ok(Math.abs(wide.sense - founder.sense - 2 * (mild.sense - founder.sense)) < 1e-9);

// The hunter sees ambiguous projected motion across species boundaries.
// Facing direction and species labels cannot change the image score.
const tank = new World(63, { ...OCEAN, basin: true, width: 600, height: 400,
  origin: 'soup', initialPop: 0, visualLock: 2.5 }, { empty: true });
const eye = tank.spawnCreature({ ...cloneGenome(founder), diet: 0.9, size: 6 }, { x: 200, y: 200, angle: 0, energy: 65 });
const target = tank.spawnCreature(cloneGenome(founder), { x: 221, y: 200, angle: 1 });
const neighbour = tank.spawnCreature(cloneGenome(founder), { x: 222, y: 208, angle: -1 });
target.vy = neighbour.vy = 1.4;
const image = visualOverlap(eye, target, neighbour);
assert.ok(image > 0);
assert.ok(image > visualOverlap(eye, target, { ...neighbour, vy: -1.4 }));
assert.equal(visualOverlap(eye, target, { ...neighbour, x: 180 }), 0);
assert.equal(visualOverlap(eye, target, { ...neighbour, radius: 0.5 }), 0);
assert.equal(image, visualOverlap(eye, target, { ...neighbour, species: target.species, angle: 1 }));
tank.creatureGrid.build(tank.creatures);
function windup() {
  eye.hunt = null;
  tank.aim(eye, 0);
  assert.equal(eye.hunt.o, target);
  return eye.hunt.wait;
}
const delayed = windup();
neighbour.vis = 0;
const clear = windup();
neighbour.vis = 1;
assert.ok(delayed > clear && delayed <= Math.ceil(clear * 3.5));
tank.opts.confusion = false;
assert.equal(windup(), clear);
tank.opts.confusion = true;
assert.equal(windup(), delayed);
const savedLock = World.deserialize(tank.serialize()).creatures[0].hunt;
assert.equal(savedLock.wait, delayed);
assert.equal(savedLock.o.id, target.id);
// The distractor can belong to the hunter's own species. Changing its
// velocity alone should alter the delay.
neighbour.species = eye.species;
assert.equal(windup(), delayed);
neighbour.vy = -target.vy;
assert.ok(windup() < delayed);
neighbour.vy = target.vy;
tank.opts.visualLock = 0;
assert.equal(windup(), clear);

// dx and dy point from a swimmer to the source. A moving body gives
// cover behind it and to the side. A uniform current alone gives none.
const source = { vx: 1.5, vy: 0, size: 3 };
const behind = wakeCover(source, 10, 0, 100);
assert.ok(behind > wakeCover(source, 20, 0, 400));
assert.equal(wakeCover(source, 0, 10, 100), behind);
assert.equal(wakeCover(source, -10, 0, 100), 0);
assert.equal(wakeCover(source, 30, 0, 900), 0);
assert.equal(wakeCover({ ...source, vx: 0 }, 10, 0, 100), 0);
assert.equal(wakeCover({ ...source, heldBy: {} }, 10, 0, 100), 0);
assert.equal(swimmingLoad(1, 0, behind), 1);
assert.equal(swimmingLoad(1, 1, 1), 1);
assert.ok(swimmingLoad(1, 1, 0) > swimmingLoad(1, 1, behind));
assert.ok(swimmingLoad(1, 1, 0) > swimmingLoad(0.2, 1, 0));

// A different species can be sensed without becoming kin. Equal and
// opposite velocities cancel. The founder still has no social turn.
function neighbours(velocities, size = 3, lateral = OCEAN.lateral) {
  const w = new World(1, { ...OCEAN, width: 600, height: 400, origin: 'soup', basin: true,
    lateral, currentStrength: 0, environment: false, learning: false }, { empty: true });
  w.tick = 270;
  const add = (x, scale) => w.spawnCreature(cloneGenome(founder), { x, y: 200, angle: 0, size: scale });
  const me = add(300, 3);
  velocities.forEach((v, i) => { add(i ? 285 : 315, size).vy = v; });
  w.step();
  assert.equal(me.kinN, 0);
  assert.equal(w.flow.shear, 0);
  return me;
}
const left = neighbours([1]), right = neighbours([-1]);
assert.ok(left.input[IN.kinHead] > 0.9 && right.input[IN.kinHead] < -0.9);
assert.equal(left.turn, right.turn);
assert.ok(left.draft > 0);
assert.equal(neighbours([0]).draft, 0);
for (const fish of [neighbours([1, -1]), neighbours([0]), neighbours([1], 6), neighbours([1], 3, 0)]) {
  assert.equal(fish.input[IN.kinHead], 0);
}

// The same sense can produce either response. Non-lateral channels and
// scalar decisions are even under reflection, the turn changes sign.
for (const source of [IN.current, IN.kinHead, IN.kin + 1, IN.threat, IN.food]) {
  for (const sign of [-1, 1]) {
    const g = cloneGenome(founder);
    g.w.fill(0);
    g.w[source] = sign;
    g.w[source + 1] = 0.6;
    g.w[IN.bias] = 0.25;
    g.w[outputBiasIndex(OUT.turn) + 1] = 1;
    g.w[outputBiasIndex(OUT.thrust) + 1] = 1;
    g.leak[0] = 0.3;
    mirrorPair(g, 0, 1);
    const turn = side => {
      const input = new Float32Array(N_IN), out = new Float32Array(N_OUT);
      input[source] = side;
      input[source + 1] = 0.5;
      input[IN.bias] = 1;
      think(g.w, input, new Float32Array(N_HID), out, g.leak);
      return out;
    };
    const a = turn(1), b = turn(-1);
    assert.equal(a[OUT.turn], -b[OUT.turn]);
    assert.equal(Math.sign(a[OUT.turn]), sign);
    assert.equal(a[OUT.thrust], b[OUT.thrust]);
    assert.equal(turn(0)[OUT.turn], 0);
  }
}

// Loom changes a sensation, not the direction chosen in response.
function looming(away) {
  const {world, prey, hunter} = startEncounter(founder, 13, 1, false, true);
  if (away) {
    hunter.angle += Math.PI;
    for (const field of ['hx','hy','vx','vy']) hunter[field] *= -1;
  }
  world.step();
  assert.equal(prey.seeThreat, hunter);
  return [Math.hypot(prey.input[11], prey.input[12]), prey.turn];
}
const [closing, a] = looming(false), [departing, b] = looming(true);
assert.ok(closing > departing && departing > 0);
assert.equal(a, b);
for (const method of ['jet', 'leap']) {
  const { world, prey, hunter } = startEncounter(founder, 15, 1);
  world.opts.freeResponses = true;
  const before = prey.angle;
  world[method](prey, hunter);
  assert.equal(prey.angle, before);
}

// Plankton convergence redistributes existing material. Check the entire
// ledger over a full row sweep, including births, decay and terrain.
const fields = ocean.fields;
const ledger = () => fields.totals().all + fields.lost - fields.gained;
const original = ledger();
for (let t = 0; t < 90; t++) fields.step(t, 0.8, 1, true);
assert.ok(Math.abs(ledger() - original) < 0.05);
assert.ok(fields.P.every((v, i) => v >= 0 && (fields.water[i] || v === 0)));

// The parent's reserves fund the entire clutch. Nobody initializes a
// common heading. Mutating one sibling must leave all others unchanged.
const p = ocean.creatures[0];
p.children = 2;
p.energy = p.cap;
ocean.opts.gifts = false;
ocean.opts.leaps = 0;
const before = p.energy;
ocean.reproduce(p);
const brood = ocean.creatures.slice(1);
assert.equal(brood.length, OCEAN.batch);
assert.equal(new Set(brood.map(c => c.angle)).size, brood.length);
assert.equal(new Set(brood.map(c => c.genome.w)).size, brood.length);
assert.ok(Math.abs(brood.reduce((s, c) => s + c.energy, 0) - (before - p.energy) * 0.8) < 1e-6);

const messages = [];
const host = new SimHost(m => messages.push(m), { schedule() {} });
host.world = ocean;
host.afterWorldChange();
assert.equal(host.schools, null);
await host.handle({ type: 'watchSchools', on: true });
for (let i = 0; i < 20; i++) host.step();
assert.equal(host.schools.k, 2);
await host.handle({ type: 'watchSchools', on: false });
assert.equal(host.schools, null);
host.select(brood[0].id);
const snapshot = JSON.stringify(ocean.serialize());
await host.handle({ type: 'trial' });
const trial = messages.at(-1);
assert.equal(trial.type, 'trial');
assert.equal(trial.selected.id, brood[0].id);
assert.equal(trial.lateral, OCEAN.lateral);
assert.equal(trial.visualLock, OCEAN.visualLock);
assert.ok(trial.escape.gen > 0);
assert.equal(JSON.stringify(ocean.serialize()), snapshot);
const restored = World.deserialize(JSON.parse(snapshot));
assert.equal(restored.opts.freeResponses, true);
assert.equal(restored.opts.roughWater, true);
assert.equal(restored.opts.lateral, OCEAN.lateral);
const legacy = new World(7, { scenario: 'open' });
assert.equal(World.deserialize(legacy.serialize()).opts.freeResponses, undefined);

// A real sighting may be shorter than the interval between frames.
// Keep a swimmer's inherited brain for study, even after tracking stops.
// Keep this recorded sighting from the original open-ocean profile.
host.world = new World(4, { freeResponses: true, localMotion: true, fronts: true, loom: true,
  batch: 5, pointScale: 0.65, branching: 0.4, mirror: 0.18 });
host.afterWorldChange();
await host.handle({ type: 'watchSchools', on: true });
for (let t = 0; t < 4600 && !host.schoolDonor; t++) host.step();
assert.ok(host.schoolDonor);
const ids = host.schools.members;
assert.ok(ids.length >= 4 && ids.includes(host.schoolDonor.id));
while (host.schools.members.length && host.schools.k < 480) host.step();
host.sendFrame();
assert.ok(messages.findLast(m => m.type === 'snap').school.length >= 4);
await host.handle({type:'watchSchools', on:false});
await host.handle({type:'trial'});
assert.ok(ids.includes(messages.at(-1).last.id));
host.afterWorldChange();
assert.equal(host.schoolDonor, null);
console.log('Open ocean passed: neutral origin, gift wiring, reflection, motion, shelter, looming, currents, family investment, observer and saves.');
