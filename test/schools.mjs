// The school meter on small made-up scenes with a known answer, then on a real
// sea to make sure that measuring changes nothing. Usage: node test/schools.mjs
import { SchoolMeter } from '../src/schools.js';
import { World } from '../src/sim.js';
import { mulberry32 } from '../src/rng.js';

let failed = 0;
const check = (name, cond, info = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? ` (${info})` : ''}`);
  if (!cond) failed++;
};
const TAU = Math.PI * 2;
const fish = (id, x, y, more = {}) => ({ id, alive: true, heldBy: null, species: 1, x, y, vx: 0, vy: 0, ...more, genome: { diet: 0.1, gift: 0, ...more.genome } });
const blob = (n, x, y, more, first = 1) => Array.from({ length: n }, (_, i) => fish(first + i, x + 9 * Math.sqrt(i) * Math.cos(i * 2.4), y + 9 * Math.sqrt(i) * Math.sin(i * 2.4), more));
const head = (c, a, v) => {
  c.vx = Math.cos(a) * v;
  c.vy = Math.sin(a) * v;
};
// steer(creature, tick, random) sets the swimming; `flow` is a current that carries everyone
function film(creatures, steer, { ticks = 400, flow = 0, each, meter = new SchoolMeter() } = {}) {
  const w = { tick: 0, creatures }, rng = mulberry32(7);
  for (; w.tick < ticks; ) {
    w.tick++;
    each?.(w);
    for (const c of w.creatures) {
      steer(c, w.tick, rng);
      c.x += c.vx + flow;
      c.y += c.vy;
    }
    if (w.tick % 10 === 0) meter.sample(w);
  }
  return meter.report();
}
const pct = (r) => `schooling ${(r.schooling * 100).toFixed(0)}%, grouped ${(r.grouped * 100).toFixed(0)}%`;
const yes = (name, r, min = 0.6) => check(name, r.schooling >= min, pct(r));
const no = (name, r, more = true) => check(name, r.schooling === 0 && more, pct(r));

// --- schools
let r = film(blob(8, 0, 0), (c, t, rng) => head(c, 0.4 + (rng() - 0.5) * 0.8, 1.2));
yes('a travelling school with unsteady headings', r);
check('its size and kind are reported', r.largest === 8 && r.oneSpecies === 1 && r.grouped === 1 && r.alignment > 0.8 && r.species[0].id === 1);
yes('a school on a wide turn', film(blob(6, 0, 0), (c, t) => head(c, t / 100, 1.5)));
yes('a school that slowly changes its members', film(blob(8, 0, 0), (c) => head(c, 0, 1), {
  each: (w) => {
    if (w.tick % 60) return;
    const old = w.creatures.shift();
    w.creatures.push(fish(100 + w.tick, old.x, old.y));
  },
}), 0.4);
{
  const crowd = Array.from({ length: 40 }, (_, i) => fish(50 + i, i * 15, (i % 5) * 12 - 24));
  r = film([...blob(6, 0, 0), ...crowd], (c) => c.id < 50 && head(c, 0, 1.3));
  check('a school passing through resting prey: only the school counts', r.schooling > 0.08 && r.schooling <= 6 / 46, pct(r));
}
{
  const mixed = blob(6, 0, 0);
  mixed.forEach((c, i) => (c.species = i % 3));
  r = film(mixed, (c) => head(c, 0, 1));
  check('a school of mixed species is told apart', r.schooling > 0.6 && r.oneSpecies === 0, pct(r));
}
r = film(blob(6, 0, 0, { genome: { gift: 10 } }), (c) => head(c, 0, 1));
check('gifted shoals are kept out of the ungifted figure', r.schooling > 0.6 && r.schoolingUngifted === 0 && r.observationsUngifted === 0);

// --- not schools
r = film(blob(12, 0, 0), () => {});
no('a resting cluster', r, r.grouped === 1);
no('a cluster carried by the current', film(blob(12, 0, 0), () => {}, { flow: 1.5 }));
no('a cluster swimming in place against the current', film(blob(12, 0, 0), (c) => head(c, Math.PI, 1.5), { flow: 1.5 }));
no('a tight mill going nowhere', film(blob(8, 0, 0), (c, t) => head(c, t / 10, 1.5)));
const orbit = Array.from({ length: 8 }, (_, i) => fish(i, 48 * Math.cos(i * TAU / 8), 48 * Math.sin(i * TAU / 8)));
r = film(orbit, (c, t) => {
  const a = c.id * TAU / 8 + 0.015 * t;
  c.vx = 48 * Math.cos(a) - c.x;
  c.vy = 48 * Math.sin(a) - c.y;
});
no('a wide mill with aligned neighbours and a stationary centre', r, r.grouped === 1 && !r.largest && !r.oneSpecies);
r = film(blob(60, 0, 0), (c, t, rng) => t % 30 === 1 && head(c, rng() * TAU, 0.8));
no('a dense crowd with random headings', r, r.grouped > 0.9);
no('two groups crossing', film([...blob(3, -150, 0), ...blob(3, 150, 0, {}, 10)], (c) => head(c, c.id < 10 ? 0 : Math.PI, 1)));
{
  // two lanes, 52 px between fish of a lane: nearly always one long chain, never the same company
  const lane = (n, x, y, first) => Array.from({ length: n }, (_, i) => fish(first + i, x + i * 52, y));
  r = film([...lane(20, 0, 0, 1), ...lane(40, -1040, 5, 101)], (c) => head(c, 0, c.id < 100 ? 0.4 : 2.4));
}
no('a stream of strangers overtaking each other', r, r.grouped > 0.3);
no('three are not a school', film(blob(3, 0, 0), (c) => head(c, 0, 1)));
r = film(blob(8, 0, 0, { genome: { diet: 0.8 } }), (c) => head(c, 0, 1));
no('hunters are not prey', r, r.observations === 0);
no('no group lasts when its members keep being replaced', film(blob(8, 0, 0), (c) => head(c, 0, 1), {
  each: (w) => {
    if (w.tick % 10 === 1) w.creatures.forEach((c, i) => i % 2 === ((w.tick / 10) | 0) % 2 && (c.id += 1000));
  },
}));

{
  // one fish keeps three companions, but they are too far apart to keep each other
  const star = [fish(1, 0, 0), ...[0, 1, 2].map((i) => fish(2 + i, 48 * Math.cos((i * TAU) / 3), 48 * Math.sin((i * TAU) / 3)))];
  const meter = new SchoolMeter();
  r = film(star, (c) => head(c, 0, 1), { meter });
  no('a lone fish with companions that do not keep each other', r, r.schoolsPerSample === 0 && r.largest === 0 && meter.members?.length === 0);
}
{
  const meter = new SchoolMeter(), sizes = [];
  const two = [...blob(5, 0, 0), ...blob(8, 0, 400, {}, 21)];
  film(two, (c, t) => head(c, 0, t <= 300 ? 1 : 0), { ticks: 500, meter, each: (w) => w.tick === 251 && sizes.push([...(meter.members ?? [])]) });
  check('the members of the largest school are named', sizes[0].sort((a, b) => a - b).join() === '21,22,23,24,25,26,27,28', sizes[0].join());
  check('and forgotten once it has stopped', meter.members?.length === 0);
}

// --- bookkeeping
{
  const meter = new SchoolMeter(), w = { tick: 0, creatures: blob(6, 0, 0) };
  const go = (n, step) => {
    for (let i = 0; i < n; i++) {
      w.tick += step;
      for (const c of w.creatures) c.x += (c.vx = 1) * step;
      meter.sample(w);
    }
  };
  go(20, 10);
  const before = meter.report();
  meter.sample(w);
  check('the same tick is counted once', meter.report().samples === before.samples);
  meter.reset();
  go(1, 10);
  check('a new period keeps the tracks', meter.report().schooling === 1);
  meter.reset();
  go(1, 50);
  check('missed samples break continuity', meter.report().schooling === 0 && meter.report().gaps === 1);
  const empty = new SchoolMeter().report();
  check('an empty report has numbers only', empty.schooling === 0 && empty.grouped === 0 && JSON.stringify(empty) === JSON.stringify(JSON.parse(JSON.stringify(empty))));
}
{
  const run = (meter) => {
    const w = new World(5, { basin: true, width: 1200, height: 800, originCells: 60 });
    for (let i = 0; i < 300; i++) {
      w.step();
      if (meter && w.tick % 10 === 0) meter.sample(w);
    }
    return JSON.stringify(w.serialize());
  };
  const meter = new SchoolMeter();
  check('measuring a real sea changes nothing in it', run(meter) === run(null) && meter.report().observations > 0, `${meter.report().observations} observations`);
}

console.log(failed ? `${failed} FAILED` : 'all school checks passed');
process.exit(failed ? 1 : 0);
