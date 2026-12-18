// tidepool — simulation core. Pure logic, no DOM: runs in the browser and in Node.
import { mulberry32, gauss } from './rng.js';
import { think, N_IN, N_HID, N_OUT, N_WEIGHTS } from './brain.js';
import { makeSpeciesName } from './names.js';

export const DEFAULTS = {
  width: 2400,
  height: 1500,
  foodRate: 3.0, // pellets per tick
  maxFood: 2200,
  mutation: 1.0,
  initialPop: 160,
  minPop: 20,
  vents: 4,
};

const SPECIES_THRESHOLD = 1.35;
const PELLET_ENERGY = 9;
const CELL = 64;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- genomes

export function randomGenome(rng) {
  const w = new Float32Array(N_WEIGHTS);
  for (let i = 0; i < N_WEIGHTS; i++) w[i] = gauss(rng) * 0.6;
  return {
    w,
    size: 3 + rng() * 3,
    sense: 60 + rng() * 80,
    diet: rng() < 0.3 ? 0.4 + rng() * 0.5 : rng() * 0.3,
    osc: 0.01 + rng() * 0.08,
  };
}

function cloneGenome(g) {
  return { w: new Float32Array(g.w), size: g.size, sense: g.sense, diet: g.diet, osc: g.osc };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function mutate(g, rng, rate) {
  const c = cloneGenome(g);
  const w = c.w;
  const p = 0.06 * rate;
  for (let i = 0; i < N_WEIGHTS; i++) {
    if (rng() < p) w[i] += gauss(rng) * 0.4;
    else if (rng() < 0.002 * rate) w[i] = gauss(rng) * 0.8;
  }
  c.size = clamp(c.size + gauss(rng) * 0.22 * rate, 2, 9);
  c.sense = clamp(c.sense + gauss(rng) * 6 * rate, 30, 200);
  c.diet = clamp(c.diet + gauss(rng) * 0.035 * rate, 0, 1);
  c.osc = clamp(c.osc + gauss(rng) * 0.004 * rate, 0.004, 0.2);
  return c;
}

export function geneticDistance(a, b) {
  let s = 0;
  for (let i = 0; i < N_WEIGHTS; i++) s += Math.abs(a.w[i] - b.w[i]);
  return (s / N_WEIGHTS) * 2.2 + Math.abs(a.size - b.size) / 2.5 + Math.abs(a.sense - b.sense) / 70 + Math.abs(a.diet - b.diet) * 3;
}

// Derived physiology — the trade-offs that make evolution interesting.
export function physiology(g) {
  const s = g.size;
  return {
    radius: s,
    cap: 30 + s * s * 5,
    maxSpeed: 2.7 * Math.pow(4 / s, 0.45),
    basal: 0.014 + 0.0024 * s * s + g.sense * 0.00022,
    lifespan: 2600 + s * 320,
  };
}

// ---------------------------------------------------------------- spatial hash

class Grid {
  constructor(w, h) {
    this.cols = Math.ceil(w / CELL);
    this.rows = Math.ceil(h / CELL);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }
  clear() {
    for (const c of this.cells) c.length = 0;
  }
  insert(x, y, idx) {
    const cx = Math.floor(x / CELL) % this.cols;
    const cy = Math.floor(y / CELL) % this.rows;
    this.cells[cy * this.cols + cx].push(idx);
  }
  // Calls fn(idx) for each item in cells overlapping a radius around (x, y), with toroidal wrap.
  query(x, y, r, fn) {
    const { cols, rows, cells } = this;
    const span = Math.min(Math.ceil(r / CELL), (Math.min(cols, rows) / 2) | 0);
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let oy = -span; oy <= span; oy++) {
      const row = (((cy + oy) % rows) + rows) % rows;
      for (let ox = -span; ox <= span; ox++) {
        const col = (((cx + ox) % cols) + cols) % cols;
        const cell = cells[row * cols + col];
        for (let i = 0; i < cell.length; i++) fn(cell[i]);
      }
    }
  }
}

// ---------------------------------------------------------------- world

export class World {
  constructor(seed = 1, opts = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.W = this.opts.width;
    this.H = this.opts.height;
    this.tick = 0;
    this.nextId = 1;
    this.nextSpeciesId = 1;
    this.creatures = [];
    this.food = []; // {x, y, e, alive}
    this.foodAcc = 0;
    this.species = new Map();
    this.events = [];
    this.history = [];
    this.historyEvery = 25;
    this.archive = [];
    this.stats = { births: 0, deaths: 0, spawns: 0, kills: 0, maxGen: 0 };
    this.creatureGrid = new Grid(this.W, this.H);
    this.foodGrid = new Grid(this.W, this.H);
    this.vents = [];
    for (let i = 0; i < this.opts.vents; i++) {
      this.vents.push({
        x: this.rng() * this.W,
        y: this.rng() * this.H,
        a: this.rng() * TAU,
        r: 90 + this.rng() * 90,
        strength: 0.6 + this.rng() * 0.8,
      });
    }
    for (let i = 0; i < 900; i++) this.spawnPellet();
    for (let i = 0; i < this.opts.initialPop; i++) this.spawnCreature(randomGenome(this.rng));
    this.log('A new tidepool forms. ' + this.opts.initialPop + ' random organisms drift in the water.', 'info');
  }

  log(text, kind = 'info') {
    this.events.push({ tick: this.tick, text, kind });
    if (this.events.length > 80) this.events.shift();
  }

  wrapDx(d) {
    const W = this.W;
    return d > W / 2 ? d - W : d < -W / 2 ? d + W : d;
  }
  wrapDy(d) {
    const H = this.H;
    return d > H / 2 ? d - H : d < -H / 2 ? d + H : d;
  }

  // Ocean current: smooth, slowly evolving vector field built from sinusoids.
  current(x, y) {
    const t = this.tick * 0.0004;
    const sx = (x / this.W) * TAU;
    const sy = (y / this.H) * TAU;
    return [
      0.22 * Math.sin(sy * 2 + t) + 0.12 * Math.cos(sx + sy - t * 1.3),
      0.22 * Math.cos(sx * 2 - t * 0.7) + 0.12 * Math.sin(sx - sy + t),
    ];
  }

  spawnPellet(x, y, e = PELLET_ENERGY) {
    if (x === undefined) {
      if (this.rng() < 0.78) {
        const v = this.vents[Math.floor(this.rng() * this.vents.length)];
        const rr = v.r * Math.abs(gauss(this.rng)) * 0.8;
        const aa = this.rng() * TAU;
        x = v.x + Math.cos(aa) * rr;
        y = v.y + Math.sin(aa) * rr;
      } else {
        x = this.rng() * this.W;
        y = this.rng() * this.H;
      }
    }
    x = ((x % this.W) + this.W) % this.W;
    y = ((y % this.H) + this.H) % this.H;
    this.food.push({ x, y, e, alive: true });
  }

  newSpecies(genome, parentId, hue) {
    const id = this.nextSpeciesId++;
    const sp = {
      id,
      name: makeSpeciesName(this.rng, genome),
      hue: ((hue % 360) + 360) % 360,
      rep: cloneGenome(genome),
      parent: parentId,
      born: this.tick,
      extinct: null,
      count: 0,
      peak: 0,
      diet: genome.diet,
      size: genome.size,
    };
    this.species.set(id, sp);
    return sp;
  }

  spawnCreature(genome, opts = {}) {
    let sp = opts.species;
    if (!sp) {
      sp = this.newSpecies(genome, null, this.rng() * 360);
      this.stats.spawns++;
    }
    const ph = physiology(genome);
    const c = {
      id: this.nextId++,
      x: opts.x ?? this.rng() * this.W,
      y: opts.y ?? this.rng() * this.H,
      angle: this.rng() * TAU,
      vx: 0,
      vy: 0,
      genome,
      size: genome.size,
      ...ph,
      lifespan: ph.lifespan * (0.85 + this.rng() * 0.3),
      energy: opts.energy ?? ph.cap * 0.5,
      age: 0,
      gen: opts.gen ?? 0,
      species: sp.id,
      parentId: opts.parentId ?? null,
      children: 0,
      kills: 0,
      eaten: 0,
      alive: true,
      input: new Float32Array(N_IN),
      hid: new Float32Array(N_HID),
      out: new Float32Array(N_OUT),
      thrust: 0,
      turn: 0,
      phase: this.rng() * TAU,
      seeFood: null,
      seePeer: null,
      cause: null,
    };
    this.creatures.push(c);
    return c;
  }

  reproduce(p) {
    const rate = this.opts.mutation;
    const g = mutate(p.genome, this.rng, rate);
    const parentSp = this.species.get(p.species);
    let sp = parentSp;
    if (geneticDistance(g, parentSp.rep) > SPECIES_THRESHOLD) {
      sp = this.newSpecies(g, parentSp.id, parentSp.hue + (this.rng() < 0.5 ? -1 : 1) * (40 + this.rng() * 80));
    }
    const invest = p.energy * 0.5;
    p.energy -= invest;
    const back = p.angle + Math.PI;
    p.children++;
    this.stats.births++;
    const child = this.spawnCreature(g, {
      species: sp,
      x: p.x + Math.cos(back) * p.radius * 2,
      y: p.y + Math.sin(back) * p.radius * 2,
      energy: invest * 0.8,
      gen: p.gen + 1,
      parentId: p.id,
    });
    child.x = ((child.x % this.W) + this.W) % this.W;
    child.y = ((child.y % this.H) + this.H) % this.H;
    if (child.gen > this.stats.maxGen) this.stats.maxGen = child.gen;
  }

  die(c, cause) {
    c.alive = false;
    c.cause = cause;
    this.stats.deaths++;
    if (c.children >= 2) {
      this.archive.push({ genome: c.genome, species: c.species, score: c.children + c.age / 2000 });
      if (this.archive.length > 60) {
        this.archive.sort((a, b) => b.score - a.score);
        this.archive.length = 40;
      }
    }
    if (cause !== 'eaten') {
      const n = Math.round(c.size * 1.2);
      for (let i = 0; i < n; i++) {
        this.spawnPellet(c.x + gauss(this.rng) * c.radius * 2, c.y + gauss(this.rng) * c.radius * 2, 6);
      }
    }
  }

  // ------------------------------------------------------------ main step
  step() {
    const { W, H, rng } = this;
    this.tick++;

    // vents wander
    for (const v of this.vents) {
      v.a += gauss(rng) * 0.02;
      v.x = (v.x + Math.cos(v.a) * 0.12 + W) % W;
      v.y = (v.y + Math.sin(v.a) * 0.12 + H) % H;
    }

    // food growth
    this.foodAcc += this.opts.foodRate;
    while (this.foodAcc >= 1) {
      this.foodAcc -= 1;
      if (this.food.length < this.opts.maxFood) this.spawnPellet();
    }

    // food drifts in the current (update a rotating slice to keep it cheap)
    const food = this.food;
    for (let i = this.tick & 3; i < food.length; i += 4) {
      const f = food[i];
      const [cx, cy] = this.current(f.x, f.y);
      f.x = (f.x + cx * 1.2 + W) % W;
      f.y = (f.y + cy * 1.2 + H) % H;
    }

    // rebuild spatial grids
    const cs = this.creatures;
    this.foodGrid.clear();
    for (let i = 0; i < food.length; i++) this.foodGrid.insert(food[i].x, food[i].y, i);
    this.creatureGrid.clear();
    for (let i = 0; i < cs.length; i++) this.creatureGrid.insert(cs[i].x, cs[i].y, i);

    // sense + think + act
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (!c.alive) continue;
      this.senseAndThink(c, i);
    }

    // move, eat, metabolise
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (!c.alive) continue;
      this.act(c, i);
    }

    // reproduction & death
    const n = cs.length;
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      if (!c.alive) continue;
      c.age++;
      if (c.energy <= 0) this.die(c, 'starved');
      else if (c.age > c.lifespan) this.die(c, 'old age');
      else if (c.energy > c.cap * 0.8 && c.age > 150) this.reproduce(c);
    }

    // compaction
    if (this.tick % 2 === 0 || food.length > this.opts.maxFood) {
      let j = 0;
      for (let i = 0; i < food.length; i++) if (food[i].alive) food[j++] = food[i];
      food.length = j;
    }
    {
      let j = 0;
      for (let i = 0; i < cs.length; i++) if (cs[i].alive) cs[j++] = cs[i];
      cs.length = j;
    }

    // keep life going: reseed from the archive of successful genomes
    if (cs.length < this.opts.minPop) {
      const fromArchive = this.archive.length > 0 && rng() < 0.7;
      if (fromArchive) {
        const a = this.archive[Math.floor(rng() * this.archive.length)];
        const sp = this.species.get(a.species);
        const g = mutate(a.genome, rng, 1.5);
        if (sp && sp.count > 0) this.spawnCreature(g, { species: sp });
        else this.spawnCreature(g);
      } else {
        this.spawnCreature(randomGenome(rng));
      }
    }

    this.updateSpecies();
    if (this.tick % this.historyEvery === 0) this.recordHistory();
  }

  senseAndThink(c, idx) {
    const inp = c.input;
    const sense = c.genome.sense;
    const s2 = sense * sense;
    const food = this.food;
    const cs = this.creatures;
    const x = c.x;
    const y = c.y;

    // nearest food
    let best = s2;
    let bi = -1;
    let bdx = 0;
    let bdy = 0;
    this.foodGrid.query(x, y, sense, (j) => {
      const f = food[j];
      if (!f.alive) return;
      const dx = this.wrapDx(f.x - x);
      const dy = this.wrapDy(f.y - y);
      const d2 = dx * dx + dy * dy;
      if (d2 < best) {
        best = d2;
        bi = j;
        bdx = dx;
        bdy = dy;
      }
    });
    c.seeFood = bi >= 0 ? food[bi] : null;
    if (bi >= 0) {
      const a = Math.atan2(bdy, bdx) - c.angle;
      inp[0] = Math.sin(a);
      inp[1] = Math.cos(a);
      inp[2] = 1 - Math.sqrt(best) / sense;
    } else {
      inp[0] = 0;
      inp[1] = 0;
      inp[2] = 0;
    }

    // nearest peer
    best = s2;
    let peer = null;
    this.creatureGrid.query(x, y, sense, (j) => {
      if (j === idx) return;
      const o = cs[j];
      if (!o.alive) return;
      const dx = this.wrapDx(o.x - x);
      const dy = this.wrapDy(o.y - y);
      const d2 = dx * dx + dy * dy;
      if (d2 < best) {
        best = d2;
        peer = o;
        bdx = dx;
        bdy = dy;
      }
    });
    c.seePeer = peer;
    if (peer) {
      const a = Math.atan2(bdy, bdx) - c.angle;
      inp[3] = Math.sin(a);
      inp[4] = Math.cos(a);
      inp[5] = 1 - Math.sqrt(best) / sense;
      inp[6] = clamp((peer.size - c.size) / c.size, -1, 1);
      inp[7] = peer.genome.diet * 2 - 1;
      inp[8] = peer.species === c.species ? 1 : -1;
    } else {
      inp[3] = inp[4] = inp[5] = inp[6] = inp[7] = inp[8] = 0;
    }

    inp[9] = (c.energy / c.cap) * 2 - 1;
    inp[10] = Math.hypot(c.vx, c.vy) / c.maxSpeed;
    inp[11] = c.out[2];
    inp[12] = c.out[3];
    inp[13] = Math.sin(c.age * c.genome.osc);
    inp[14] = 1;

    think(c.genome.w, inp, c.hid, c.out);
    c.turn = c.out[0] * 0.16;
    c.thrust = (c.out[1] + 1) * 0.5;
  }

  act(c, idx) {
    const { W, H } = this;
    c.angle += c.turn;
    if (c.angle > Math.PI) c.angle -= TAU;
    else if (c.angle < -Math.PI) c.angle += TAU;
    const acc = (c.maxSpeed / 10) * c.thrust;
    c.vx = (c.vx + Math.cos(c.angle) * acc) * 0.9;
    c.vy = (c.vy + Math.sin(c.angle) * acc) * 0.9;
    const [cx, cy] = this.current(c.x, c.y);
    c.x = (c.x + c.vx + cx * 0.5 + W) % W;
    c.y = (c.y + c.vy + cy * 0.5 + H) % H;
    c.phase += 0.15 + c.thrust * 0.5;

    c.energy -= c.basal + c.thrust * c.thrust * c.size * 0.012 + Math.abs(c.turn) * 0.02;

    const diet = c.genome.diet;
    const reach = c.radius + 2;

    // grazing
    if (diet < 0.92) {
      const food = this.food;
      this.foodGrid.query(c.x, c.y, reach, (j) => {
        const f = food[j];
        if (!f.alive) return;
        const dx = this.wrapDx(f.x - c.x);
        const dy = this.wrapDy(f.y - c.y);
        if (dx * dx + dy * dy < reach * reach) {
          f.alive = false;
          c.energy = Math.min(c.cap, c.energy + f.e * (1 - diet * diet) * 1.1);
          c.eaten++;
        }
      });
    }

    // predation
    if (diet > 0.3) {
      const cs = this.creatures;
      this.creatureGrid.query(c.x, c.y, c.radius + 10, (j) => {
        if (j === idx || !c.alive) return;
        const o = cs[j];
        if (!o.alive || o.species === c.species || o.size * 1.05 > c.size) return;
        const dx = this.wrapDx(o.x - c.x);
        const dy = this.wrapDy(o.y - c.y);
        const r = c.radius + o.radius;
        if (dx * dx + dy * dy < r * r) {
          const gain = (o.energy * 0.7 + o.size * o.size * 4) * diet;
          c.energy = Math.min(c.cap, c.energy + gain);
          c.kills++;
          this.stats.kills++;
          o.killedBy = c.species;
          this.die(o, 'eaten');
        }
      });
    }
  }

  updateSpecies() {
    for (const sp of this.species.values()) if (sp.extinct === null) sp._n = 0;
    for (const c of this.creatures) this.species.get(c.species)._n++;
    for (const sp of this.species.values()) {
      if (sp.extinct !== null) continue;
      sp.count = sp._n;
      if (sp.count > sp.peak) sp.peak = sp.count;
      if (!sp.announced && sp.count >= 10) {
        sp.announced = true;
        const parent = sp.parent !== null ? this.species.get(sp.parent) : null;
        const kind = sp.diet > 0.6 ? 'predator' : sp.diet > 0.3 ? 'omnivore' : 'grazer';
        this.log(
          `<b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b>, ${kind === 'omnivore' ? 'an' : 'a'} ${kind}, is thriving` +
            (parent ? ` — descended from <i>${parent.name}</i>.` : '.'),
          'birth',
        );
      }
      if (sp.count === 0) {
        sp.extinct = this.tick;
        // Only narrate the passing of species that actually made it.
        if (sp.announced) {
          this.log(`<i style="color:hsl(${sp.hue},40%,60%)">${sp.name}</i> went extinct after ${(this.tick - sp.born).toLocaleString()} ticks (peak ${sp.peak}).`, 'death');
        }
      }
    }
    // Forget tiny extinct lineages so memory stays bounded on long runs.
    if (this.tick % 500 === 0) {
      const live = new Set();
      for (const h of this.history) for (let k = 0; k < h.sp.length; k += 2) live.add(h.sp[k]);
      for (const [id, sp] of this.species) {
        if (sp.extinct !== null && !live.has(id) && !this.archive.some((a) => a.species === id)) this.species.delete(id);
      }
    }
  }

  recordHistory() {
    let herb = 0, omni = 0, carn = 0;
    for (const c of this.creatures) {
      const d = c.genome.diet;
      if (d < 0.35) herb++;
      else if (d < 0.65) omni++;
      else carn++;
    }
    const sp = [];
    for (const s of this.species.values()) if (s.extinct === null && s.count > 0) sp.push(s.id, s.count);
    this.history.push({ tick: this.tick, pop: this.creatures.length, food: this.food.length, herb, omni, carn, sp });
    // Adaptive resolution: keep the whole history, halving resolution when it gets long.
    if (this.history.length > 720) {
      this.history = this.history.filter((_, i) => i % 2 === 0);
      this.historyEvery *= 2;
    }
  }

  // Helpers for the UI
  livingSpecies() {
    return [...this.species.values()].filter((s) => s.extinct === null && s.count > 0).sort((a, b) => b.count - a.count);
  }

  creatureAt(x, y, slop = 8) {
    let best = null;
    let bd = Infinity;
    for (const c of this.creatures) {
      const dx = this.wrapDx(c.x - x);
      const dy = this.wrapDy(c.y - y);
      const d = Math.hypot(dx, dy) - c.radius;
      if (d < slop && d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  feed(x, y, n = 12) {
    for (let i = 0; i < n; i++) this.spawnPellet(x + gauss(this.rng) * 18, y + gauss(this.rng) * 18);
  }
}
