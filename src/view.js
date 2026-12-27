// The page's side of the simulation: a mirror of the world, rebuilt from the
// host's snapshots, with just the parts the renderer, charts and panels read.
// The Engine talks to the host in a Web Worker, or runs it on the page when
// module workers are unavailable (old browsers, or a page opened from disk).
import { CR, BR } from './host.js?v=202612271347';
import { Motion } from './motion.js?v=202612271347';

const TAU = Math.PI * 2;

export class WorldView {
  constructor() {
    this.motion = new Motion(); // plays creatures back smoothly between snapshots
    this.reset({});
  }

  reset(meta) {
    this.ready = false;
    this.motion.reset();
    this.tick = 0;
    this.creatures = [];
    this.byId = new Map();
    this.foodXY = new Float32Array(0); // meat and krill
    this.foodStock = 0; // plankton and algae in the whole sea
    this.fields = null; // { C, R, cell, px } the living water, 4 bytes a cell
    this.fieldsVersion = 0;
    this.flashes = [];
    this.strikes = []; // recent strikes: { kind, x, y, tick, by, of, r, sp, a }
    this.bodies = []; // the dead, being eaten or rotting away
    this.bodyById = new Map();
    this.plumes = [];
    this.vents = [];
    this.blooms = [];
    this.scents = [];
    this.rocks = [];
    this.kelp = [];
    this.bushes = [];
    this.leaves = [];
    this.pebbles = [];
    this.upwellings = [];
    this.envT = null;
    this.envCols = 48;
    this.envRows = 30;
    this.envVersion = 0;
    this.species = new Map();
    this.history = [];
    this.events = [];
    this.eventSeq = 0;
    this.marks = [];
    this.records = {};
    this.liveRecords = {};
    this.stats = { births: 0, deaths: 0, spawns: 0, kills: 0, maxGen: 0 };
    this.flags = {};
    this.opts = meta.opts || { seasonLength: 9000, seasons: 0.5, environment: true };
    this.seed = 0;
    this.W = this.opts.width || 4800;
    this.H = this.opts.height || 2700;
    this.terrain = null; // { W, H, C, R, cell, rgba, boulders, islands }
    this.terrainVersion = 0;
    this.flow = null; // { C, R, cell, u, v }
    this.light = 1;
    this.day = 0.25;
    this.geysers = [];
    this.whales = [];
  }

  // the sea floor under (x, y): depth (-0.6..1, below 0 is land), habitat, distance to rock
  terrainCell(x, y) {
    const t = this.terrain;
    if (!t) return null;
    const i = Math.max(0, Math.min(t.C - 1, Math.floor(x / t.cell))), j = Math.max(0, Math.min(t.R - 1, Math.floor(y / t.cell)));
    const k = (j * t.C + i) * 4;
    return { depth: (t.rgba[k] / 255) * 1.6 - 0.6, hab: t.rgba[k + 1], sdf: t.rgba[k + 2] / 2 - 64, encl: t.rgba[k + 3] / 255 };
  }
  current(x, y) {
    const F = this.flow;
    if (!F) return [0, 0];
    {
      let fx = x / F.cell, fy = y / F.cell;
      fx = fx < 0 ? 0 : fx > F.C - 1.001 ? F.C - 1.001 : fx;
      fy = fy < 0 ? 0 : fy > F.R - 1.001 ? F.R - 1.001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * F.C + i, U = F.u, V = F.v;
      const a = U[k] + (U[k + 1] - U[k]) * tx, b = U[k + F.C] + (U[k + F.C + 1] - U[k + F.C]) * tx;
      const c = V[k] + (V[k + 1] - V[k]) * tx, d = V[k + F.C] + (V[k + F.C + 1] - V[k + F.C]) * tx;
      return [a + (b - a) * ty, c + (d - c) * ty];
    }
  }
  // how much algae stands at (x, y), 0 (grazed bare) .. 1 ("full" per cell or more)
  stand(x, y, full) {
    const f = this.fields;
    if (!f) return 1;
    const i = Math.max(0, Math.min(f.C - 1, Math.floor(x / f.cell))), j = Math.max(0, Math.min(f.R - 1, Math.floor(y / f.cell)));
    return Math.min(1, f.px[(j * f.C + i) * 4 + 1] / 4 / full);
  }
  plumeStrength(p) {
    return p.peak * Math.sin(Math.PI * Math.min(1, p.age / p.life));
  }
  seasonPhase() {
    return (this.tick % this.opts.seasonLength) / this.opts.seasonLength;
  }
  seasonName() {
    const p = this.seasonPhase();
    return p < 0.25 ? 'spring' : p < 0.5 ? 'summer' : p < 0.75 ? 'autumn' : 'winter';
  }
  year() {
    return Math.floor(this.tick / this.opts.seasonLength) + 1;
  }
  livingSpecies() {
    return [...this.species.values()].filter((s) => s.extinct === null && s.count > 0).sort((a, b) => b.count - a.count);
  }
  creatureAt(x, y, slop = 8) {
    let best = null;
    let bd = Infinity;
    for (const c of this.creatures) {
      const d = Math.hypot(c.x - x, c.y - y) - c.radius;
      if (d < slop && d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }
  learnedShift(c) {
    return c.shift || 0;
  }

  // Move everything to where it should be shown at this moment.
  animate(now) {
    this.motion.update(this.creatures, now, this.byId, this.bodies);
  }
  get ghosts() {
    return this.motion.ghosts;
  }

  // Apply a snapshot. Creature objects are reused by id, so the page can keep
  // holding the one it follows. Returns what happened to the followed creature.
  applySnap(s) {
    this.ready = true;
    this.tick = s.tick;
    const cr = s.cr;
    const n = cr.length / CR;
    const list = new Array(n);
    const seen = new Map();
    for (let i = 0, o = 0; i < n; i++, o += CR) {
      const id = cr[o];
      let c = this.byId.get(id);
      if (!c) c = { id, genome: { diet: 0, mouth: 0.5 }, cap: 1, alive: true };
      // where it was in this snapshot; motion.js works out where to show it
      c.rx = cr[o + 1];
      c.ry = cr[o + 2];
      c.ra = cr[o + 3];
      c.rr = cr[o + 4];
      c.species = cr[o + 5];
      c.energy = cr[o + 6];
      c.cap = 1;
      c.glow = cr[o + 7];
      c.thrust = cr[o + 8];
      if (!c.m) c.phase = cr[o + 9];
      c.genome.diet = cr[o + 10];
      const flags = cr[o + 11];
      c.sick = flags & 1 ? 1 : 0;
      c.seeking = flags & 2 ? 1 : 0;
      c.covered = (flags & 4) !== 0;
      c.sprinting = (flags & 8) !== 0;
      c.poison = ((flags >> 4) & 7) / 7;
      c.armour = ((flags >> 7) & 7) / 7;
      c.nausea = flags & 1024 ? 1 : 0;
      c.bush = (flags & 2048) !== 0;
      c.exposed = (flags & 4096) !== 0;
      c.puffed = (flags & 8192) !== 0;
      c.carrying = (flags & 16384) !== 0;
      c.crevice = (flags & 32768) !== 0;
      c.inGrass = (flags & 65536) !== 0;
      const gift = cr[o + 24];
      c.gift = gift & 31;
      c.mask = ((gift >> 5) & 7) / 7;
      c.stunned = (gift & 256) !== 0;
      c.spooked = (gift & 512) !== 0;
      c.luring = (gift & 1024) !== 0;
      c.lured = (gift & 2048) !== 0;
      c.venom = (gift & 4096) !== 0;
      c.docked = (gift & 8192) !== 0;
      c.shelled = (gift & 16384) !== 0;
      c.air = (gift & 32768) !== 0;
      c.inked = (gift & 65536) !== 0;
      c.parasites = cr[o + 12];
      c.age = cr[o + 13];
      if (!c.genome.w) c.genome.mouth = cr[o + 14];
      c.rStrike = cr[o + 15];
      c.rWith = cr[o + 16];
      c.rShare = cr[o + 17];
      c.marks = cr[o + 18];
      c.rHold = cr[o + 21];
      c.rAt = cr[o + 22];
      c.gripping = cr[o + 23] % 2;
      c.contested = cr[o + 23] >= 2;
      const snap = cr[o + 19], food = cr[o + 20];
      c.snapKind = Math.floor(snap / 1000);
      c.snapTick = s.tick - (snap % 1000);
      c.foodKind = Math.floor(food);
      c.foodRate = food - c.foodKind;
      c.alive = true;
      list[i] = c;
      seen.set(id, c);
    }
    const dead = [];
    for (const [id, c] of this.byId) {
      if (seen.has(id)) continue;
      c.alive = false;
      dead.push(c);
    }
    // the dead leave a body: the same fish, now limp, so nothing changes places
    const lying = new Map(), B = s.bodies || [];
    for (let o = 0; o < B.length; o += BR) {
      const id = B[o];
      let b = this.bodyById.get(id);
      if (!b) {
        b = this.byId.get(id);
        if (!b || b.m === undefined) b = { id, genome: { diet: B[o + 7], mouth: 0.5 }, cap: 1, energy: 0.6, x: B[o + 1], y: B[o + 2], angle: B[o + 3], radius: B[o + 4], size: B[o + 4], limp: this.byId.size ? 0.6 : 1, phase: 0, effort: 0 };
        b.isBody = true;
        b.alive = false;
        b.species = B[o + 5];
        b.glow = b.thrust = 0;
        b.sprinting = b.puffed = b.covered = b.crevice = b.inGrass = false;
        b.left = B[o + 6];
      }
      b.rx = B[o + 1];
      b.ry = B[o + 2];
      b.rLeft = B[o + 6];
      lying.set(id, b);
    }
    for (const [id, b] of this.bodyById) if (!lying.has(id)) dead.push(b); // (eaten up or rotted away)
    this.strikes = s.strikes || [];
    const eaters = new Map();
    for (const e of this.strikes) if (e.kind === 'gulp' || e.kind === 'seize') eaters.set(e.of, e.by);
    const lost = dead.filter((c) => !lying.has(c.id));
    for (const c of lost) c.eater = c.isBody ? null : seen.get(c.rStrike === 4 ? c.rWith : eaters.get(c.id)) || null;
    this.motion.receive(s.tick, list, lost, performance.now());
    this.bodyById = lying;
    this.bodies = [...lying.values()];
    this.byId = seen;
    this.creatures = list;
    this.foodXY = s.food; // (x, y, kind) triples
    if (s.fields) {
      this.fields = s.fields;
      this.fieldsVersion++;
    }
    this.blooms = s.blooms || [];
    this.scents = s.scents || [];
    this.flashes = s.flashes;
    this.plumes = s.plumes;
    this.vents = s.vents;
    if (s.env) {
      this.envT = s.env.T;
      this.envCols = s.env.cols;
      this.envRows = s.env.rows;
      this.envVersion = s.env.version;
    }
    if (s.rocks) this.rocks = s.rocks.map(([x, y, r]) => ({ x, y, r }));
    if (s.kelp) this.kelp = s.kelp.map(([x, y, r]) => ({ x, y, r }));
    if (s.bushes) this.bushes = s.bushes.map(([x, y, r]) => ({ x, y, r }));
    if (s.leaves) {
      this.leaves = [];
      for (let i = 0; i < s.leaves.length; i += 3) this.leaves.push({ x: s.leaves[i], y: s.leaves[i + 1], r: s.leaves[i + 2] });
    }
    this.upwellings = s.upwellings || [];
    if (s.pebbles) {
      this.pebbles = [];
      for (let i = 0; i < s.pebbles.length; i += 3) this.pebbles.push({ x: s.pebbles[i], y: s.pebbles[i + 1], r: s.pebbles[i + 2] });
    }
    if (s.terrain) {
      this.terrain = s.terrain;
      this.terrainVersion++;
    }
    if (s.flow) this.flow = s.flow;
    if (s.ocean) {
      this.light = s.ocean.light;
      this.day = s.ocean.day;
      this.geysers = s.ocean.geysers;
      this.whales = s.ocean.whales;
    }
    if (s.sum) this.applySummary(s.sum);
    const sel = s.sel ? this.applySelected(s.sel) : null;
    if (sel) sel.n = s.sel.n;
    return sel;
  }

  applySelected(d) {
    if (d.gone) return d;
    const c = this.byId.get(d.id);
    if (!c) return null;
    // its place, heading and size come from the smooth playback
    const { x, y, angle, size, radius, ...facts } = d.f;
    Object.assign(c, facts);
    c.input = d.input;
    c.hid = d.hid;
    c.out = d.out;
    c.shift = d.shift;
    c.samples = d.samples;
    c.estimate = d.estimate;
    if (d.genome) {
      c.genome = d.genome; // the whole genome, while it is followed
      c.w = d.genome.w;
    }
    if (d.w) c.w = d.w;
    const at = (p) => (p ? { x: p[0], y: p[1], alive: true, species: p[2] } : null);
    c.seeFood = at(d.senses.food);
    c.seePeer = at(d.senses.peer);
    c.seeThreat = at(d.senses.threat);
    c.seePrey = at(d.senses.prey);
    c.seeMate = at(d.senses.mate);
    return { creature: c, heir: d.heir, cause: d.cause, eaten: d.eaten };
  }

  applySummary(m) {
    this.stats = m.stats;
    this.stalk = m.stalk; // hunters closing in on their prey: [id, how promising]
    this.records = m.records;
    this.liveRecords = m.liveRecords;
    this.flags = m.flags;
    this.marks = m.marks;
    this.opts = m.opts;
    this.seed = m.seed;
    this.W = m.W;
    this.H = m.H;
    this.foodStock = m.foodStock;
    this.envCols = m.envCols;
    this.envRows = m.envRows;
    const sp = new Map();
    for (const s of m.species) sp.set(s.id, s);
    this.species = sp;
    if (m.history.reset) this.history = m.history.entries.slice();
    else if (m.history.entries.length) this.history.push(...m.history.entries);
    if (m.events.length) {
      this.events.push(...m.events);
      if (this.events.length > 400) this.events.splice(0, this.events.length - 400);
    }
    this.eventSeq = m.eventSeq;
  }
}

export class Engine {
  constructor(handlers) {
    this.handlers = handlers;
    this.view = new WorldView();
    this.pending = false;
    this.readySeen = false;
    this.queue = []; // messages for a host that is still starting
    this.early = []; // everything sent before the first 'ready', replayed if the worker fails
    this.mode = 'worker';
    try {
      this.worker = new Worker(new URL('./worker.js?v=202612271347', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.receive(e.data);
      this.worker.onerror = (e) => {
        if (!this.readySeen) {
          if (e.preventDefault) e.preventDefault();
          this.usePage();
        } else this.handlers.onError?.(e.message || 'The simulation stopped.');
      };
    } catch {
      this.usePage();
    }
  }

  async usePage() {
    if (this.mode === 'page') return;
    this.mode = 'page';
    if (this.worker) this.worker.terminate();
    this.worker = null;
    const { SimHost } = await import('./host.js?v=202612271347');
    this.host = new SimHost((m) => this.receive(m));
    const replay = [...this.early, ...this.queue];
    this.queue = [];
    this.pending = false;
    for (const m of replay) this.host.handle(m);
  }

  send(msg) {
    if (!this.readySeen && msg.type !== 'frame') this.early.push(msg);
    if (this.worker) this.worker.postMessage(msg);
    else if (this.host) this.host.handle(msg);
    else this.queue.push(msg);
  }

  cmd(op, args) {
    this.send({ type: 'cmd', op, args });
  }

  requestFrame() {
    if (this.pending || !this.readySeen) return;
    this.pending = true;
    this.send({ type: 'frame' });
  }

  receive(m) {
    switch (m.type) {
      case 'ready':
        this.readySeen = true;
        this.early = [];
        this.pending = false;
        this.view.reset(m);
        this.handlers.onReady?.(m);
        break;
      case 'snap': {
        this.pending = false;
        const sel = this.view.applySnap(m);
        this.handlers.onSnap?.(m, sel);
        break;
      }
      case 'saved':
        this.handlers.onSaved?.(m);
        break;
      case 'trial':
        this.handlers.onTrial?.(m);
        break;
      case 'introduced':
        this.handlers.onIntroduced?.(m);
        break;
      case 'warn':
        this.handlers.onWarn?.(m.message);
        break;
      case 'error':
        this.handlers.onError?.(m.message);
        break;
    }
  }
}
