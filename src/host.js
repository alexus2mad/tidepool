// The simulation host: owns the World, runs it at the requested speed, answers
// the page with compact snapshots, applies the page's commands, and saves the
// pool. It runs inside a Web Worker (worker.js) so simulating never blocks the
// page, or on the page itself where workers are unavailable.
import { World, SCENARIOS, HUNT, dnaToGenome, GIFT } from './sim.js?v=202612262339';
import { saveRecord, loadRecord, storageAvailable } from './store.js?v=202612262339';
import { F_CELL } from './fields.js?v=202612262339';
import { hashString } from './rng.js?v=202612262339';
import { SchoolMeter } from './schools.js?v=202612262339';
import { candidates } from './trial.js?v=202612262339';
import { probe } from './probe.js?v=202612262339';

// floats per creature in a snapshot:
// id, x, y, angle, size, species, energy/cap, glow, thrust, phase, diet, flags (1 sick, 2 seeking), parasites, age, mouth,
// strike (1 coiling, 2 lunging, 3 prey in its jaws, 4 in another's jaws), whom with (id), share swallowed, bite marks,
// ticks since its jaws last snapped + 1000 x at what, what it is grazing + how fast (0..0.99)
// then of a hold: its stage plus how hard the prey thrashes (0..0.99), where the teeth are (1 head, -1 tail), and
// how firm the grip is; strike 5 is a rival pulling at the same prey
// last: its gift (0..16) + 32 x how well it blends in (0..7) + 256 stunned + 512 startled + 1024 its lure is lit + 2048 drawn to one
// + 4096 weak with venom + 8192 its tail is growing back + 16384 withdrawn + 32768 in the air + 65536 behind ink
export const CR = 25;
// floats per body of the dead: id, x, y, angle, size, species, share left, diet
export const BR = 8;
const TICKS_PER_SEC = 60; // 1x is the same speed on every display
const SUMMARY_MS = 250; // species, history, events: a few times a second is plenty
const FIELDS_MS = 500; // plankton and algae change slowly
const SAVE_MS = 20000;
// Seas from before the living water ('ocean') and classic pools ('current') ran on
// other rules. They stay in the browser's storage: never opened, never overwritten.
// Opening an experiment link must never replace the viewer's regular sea.
export function saveSlot(scenario) {
  if (scenario === 'learning') return 'learning1';
  if (scenario === 'shared') return 'shared1';
  if (scenario === 'nursery') return 'nursery1';
  if (scenario === 'estuary') return 'estuary1';
  return 'sea2';
}

export const seedFromName = (name) => (/^\d+$/.test(name) ? Number(name) >>> 0 : hashString(name));

function family(w, c) {
  return { id: c.id, gen: c.gen, name: w.species.get(c.species).name, genome: c.genome,
    lesson: canUseForecast(c) ? c.shared.model : null };
}

function canUseForecast(c) {
  return c.shared?.model && c.genome.attune && c.genome.ear != null;
}

function defaultScheduler() {
  // MessageChannel runs the next slice as soon as pending messages are handled
  // (setTimeout(0) is clamped to 4 ms when nested)
  if (typeof MessageChannel !== 'undefined') {
    const ch = new MessageChannel();
    let fn = null;
    ch.port1.onmessage = () => fn && fn();
    return (f, delay) => {
      if (delay > 0) setTimeout(f, delay);
      else {
        fn = f;
        ch.port2.postMessage(0);
      }
    };
  }
  return (f, delay) => setTimeout(f, delay);
}

export class SimHost {
  constructor(post, { schedule } = {}) {
    this.post = post;
    this.world = null;
    this.seedName = null;
    this.speed = 1;
    this.visible = true;
    this.sel = null;
    this.selectedId = null;
    this.selGenome = null;
    this.selWAt = 0;
    this.foodChain = true; // when the followed creature is eaten, follow its eater
    this.rockVersion = 0;
    this.debt = 0;
    this.lastLoop = performance.now();
    this.lastSave = performance.now();
    this.saves = new Map();
    this.loadId = 0;
    this.schedule = schedule || defaultScheduler();
    this.loopFn = () => this.loop();
    this.started = false;
    this.resetSent();
  }

  resetSent() {
    this.sent = { histLen: 0, histFirst: -1, eventSeq: 0, envVersion: -1, rockVersion: -1 };
    this.lastSummary = 0;
  }

  // ------------------------------------------------------------ messages
  async handle(m) {
    try {
      switch (m.type) {
        case 'init':
          return await this.init(m);
        case 'new':
          if (this.world && saveSlot(this.world.opts.scenario) !== saveSlot(m.scenario)) this.save();
          return this.newWorld(m.seedName, m.scenario, m.keep);
        case 'speed':
          this.speed = m.speed;
          this.debt = 0;
          return;
        case 'visible':
          this.visible = m.visible;
          return;
        case 'foodChain':
          this.foodChain = m.on;
          break;
        case 'select':
          return this.select(m.id, m.n, m.species);
        case 'watchSchools':
          // Open seas pay for tracking only while the viewer is looking.
          if (this.world.opts.freeResponses) {
            this.schools = m.on ? new SchoolMeter() : null;
            this.pendingSchool = null;
          }
          return;
        case 'trial': {
          const w = this.world;
          if (!this.schools && !w.opts.freeResponses) return;
          const pool = candidates(w), c = pool[0];
          if (!c && !this.schoolDonor) return this.post({ type: 'warn', message: 'Waiting for young prey without gifts.' });
          const escape = c && pool.reduce((a, b) => probe(b.genome).flee > probe(a.genome).flee ? b : a);
          const selected = pool.includes(this.sel) ? family(w, this.sel) : null;
          // First eligible carrier in birth order, without ranking its response.
          const carrier = pool.reduce((a, b) => b.genome.extra && (!a || b.id < a.id) ? b : a, null);
          const student = w.experience && pool.reduce((a, b) => canUseForecast(b) && (!a || b.id < a.id) ? b : a, null);
          const { learning, credit, centered, learningCap, persistence, efference } = w.opts;
          const plastic = learning && centered && credit ? { credit, centered, learningCap, persistence, efference } : null;
          const learner = plastic && pool.reduce((a, b) =>
            b.genome.learn > 0.005 && (!a || b.id < a.id) ? b : a, null);
          this.post({ type: 'trial', seed: w.seed, kin: c && family(w, c), escape: escape && family(w, escape),
            learner: learner && family(w, learner), plastic,
            student: student && family(w, student), collective: w.opts.collective,
            selected, layer: carrier && family(w, carrier), last: this.schoolDonor, loom: !!w.opts.loom, lateral: w.opts.lateral,
            visualLock: w.opts.visualLock });
          return;
        }
        case 'frame':
          return this.sendFrame();
        case 'cmd':
          return this.command(m.op, m.args || {});
        case 'save':
          return await this.save();
      }
    } catch (err) {
      this.fail(err);
    }
  }

  fail(err) {
    this.speed = 0;
    this.post({ type: 'error', message: String((err && err.message) || err), stack: err && err.stack });
  }

  // Resume the saved sea unless the page asked for a different seed;
  // otherwise start a new world (named by the page).
  async init({ seedName, fallbackName, scenario }) {
    const request = ++this.loadId, slot = saveSlot(scenario);
    let rec = null;
    if (storageAvailable()) {
      if (this.world && saveSlot(this.world.opts.scenario) !== slot) this.save();
      try {
        if (this.saves.has(slot)) await this.saves.get(slot);
        rec = await loadRecord(slot);
      } catch {
        if (this.world) return this.post({ type: 'warn', message: 'Could not open the saved sea.' });
      }
    }
    if (request !== this.loadId) return;
    if (rec && (!seedName || seedName === rec.seedName)) {
      try {
        this.world = World.deserialize(rec.world);
        this.seedName = rec.seedName;
        this.afterWorldChange();
        this.post({ type: 'ready', resumed: true, seedName: this.seedName, opts: this.world.opts, year: this.world.year(), pop: this.world.creatures.length });
        this.start();
        return;
      } catch (err) {
        this.post({ type: 'warn', message: `Could not restore the saved sea (${err.message}).` });
        if (this.world) return;
      }
    }
    this.newWorld(seedName || fallbackName || 'tide-1', scenario, {});
  }

  newWorld(seedName, scenarioKey, keep = {}) {
    this.loadId++;
    const key = SCENARIOS[scenarioKey] ? scenarioKey : 'open';
    const sc = SCENARIOS[key];
    const w = new World(seedFromName(seedName), { ...(keep || {}), ...sc.opts, scenario: key });
    if (sc.setup) sc.setup(w);
    this.world = w;
    this.seedName = seedName;
    this.afterWorldChange();
    this.post({ type: 'ready', resumed: false, seedName, opts: w.opts });
    this.start();
    this.save();
  }

  afterWorldChange() {
    this.schoolDonor = this.pendingSchool = null;
    this.schools = this.world.opts.origin === 'nursery' ? new SchoolMeter() : null;
    this.select(null);
    this.resetSent();
    this.rockVersion++;
    this.debt = 0;
  }

  // n: which choice this is, so that the page can tell late news of an earlier one;
  // species: whose kin to follow should it have died before the message got here
  select(id, n = 0, species = null) {
    this.selN = n;
    this.selSpecies = species ?? null;
    this.selectedId = id ?? null;
    this.sel = this.selectedId === null ? null : this.world.creatures.find((c) => c.id === this.selectedId) || null;
    this.selGenome = null;
  }

  command(op, a) {
    const w = this.world;
    if (!w) return;
    switch (op) {
      case 'feed':
        w.feed(a.x, a.y, a.n);
        break;
      case 'cull':
        w.cull(a.x, a.y, a.r);
        break;
      case 'addRocks':
        for (const [x, y, r] of a.list) w.addRock(x, y, r);
        this.rockVersion++;
        break;
      case 'eraseRocks':
        if (w.eraseRocks(a.x, a.y, a.r)) this.rockVersion++;
        break;
      case 'clearRocks':
        w.clearRocks();
        this.rockVersion++;
        break;
      case 'splitOcean':
        w.splitOcean();
        this.rockVersion++;
        break;
      case 'setOpt':
        w.opts[a.key] = a.value;
        break;
      case 'introduce': {
        const sp = w.introduce(dnaToGenome(a.dna), a.x, a.y, a.n || 8);
        this.post({ type: 'introduced', spId: sp.id });
        break;
      }
    }
  }

  // ------------------------------------------------------------ running
  start() {
    if (this.started) return;
    this.started = true;
    this.lastLoop = performance.now();
    this.schedule(this.loopFn, 0);
  }

  step() {
    this.world.step();
    // Measure on the simulation clock, even when the page skips frames.
    if (this.schools && this.world.tick % this.schools.o.every === 0) {
      if (this.world.tick % 600 === 0) this.schools.reset(); // bound per-species history
      this.schools.sample(this.world);
      const ids = this.schools.members;
      if (ids.length) {
        // A brief sighting can pass between two frames at high speed.
        // Retain one actual participant for testing, even if it later dies.
        // Use birth order, independent of the probe or any trial outcome.
        this.pendingSchool = ids;
        const c = this.world.creatures.find(o => ids.includes(o.id) && !o.genome.gift && o.gen > 0);
        if (c) this.schoolDonor = family(this.world, c);
      }
    }
  }

  loop() {
    const t0 = performance.now();
    const dt = Math.min(100, t0 - this.lastLoop);
    this.lastLoop = t0;
    let delay = 8;
    try {
      if (this.world && this.speed > 0 && this.visible) {
        if (this.speed >= 64) {
          // max: simulate in slices, yielding so messages (frames, commands) get through
          while (performance.now() - t0 < 12) this.step();
          delay = 0;
        } else {
          this.debt += (dt / 1000) * TICKS_PER_SEC * this.speed;
          while (this.debt >= 1) {
            this.step();
            this.debt -= 1;
            if (performance.now() - t0 > 12) {
              this.debt = 0; // can't keep up: run as fast as possible instead of spiralling
              break;
            }
          }
          delay = 4;
        }
      }
      if (this.world && performance.now() - this.lastSave > SAVE_MS) this.save();
    } catch (err) {
      this.fail(err);
    }
    this.schedule(this.loopFn, delay);
  }

  async save() {
    this.lastSave = performance.now();
    if (!this.world || !storageAvailable()) return;
    const w = this.world, tick = w.tick, slot = saveSlot(w.opts.scenario);
    let pending;
    try {
      // Capture this world before a switch. A slow compression from a
      // previous save must not finish last and replace a newer record.
      const record = { seedName: this.seedName, savedAt: Date.now(), world: w.serialize() };
      const previous = this.saves.get(slot);
      const write = () => saveRecord(record, slot);
      pending = previous ? previous.then(write, write) : write();
      this.saves.set(slot, pending);
      const r = await pending;
      if (w === this.world) this.post({ type: 'saved', ok: true, tick, bytes: r.bytes, raw: r.raw });
    } catch (err) {
      if (w === this.world) this.post({ type: 'saved', ok: false, error: String((err && err.message) || err) });
    } finally {
      if (this.saves.get(slot) === pending) this.saves.delete(slot);
    }
  }

  // ------------------------------------------------------------ snapshots
  sendFrame() {
    const w = this.world;
    if (!w) return;
    const school = this.pendingSchool ?? this.schools?.members;
    this.pendingSchool = null;
    const cs = w.creatures;
    const n = cs.length;
    const cr = new Float32Array(n * CR);
    for (let i = 0, o = 0; i < n; i++, o += CR) {
      const c = cs[i];
      cr[o] = c.id;
      cr[o + 1] = c.x;
      cr[o + 2] = c.y;
      cr[o + 3] = c.angle;
      cr[o + 4] = c.size;
      cr[o + 5] = c.species;
      cr[o + 6] = c.energy / c.cap;
      cr[o + 7] = c.glow;
      cr[o + 8] = c.thrust;
      cr[o + 9] = c.phase;
      cr[o + 10] = c.genome.diet;
      cr[o + 11] = (c.sick > 0 ? 1 : 0) | (c.seeking > 0 ? 2 : 0) | (c.covered ? 4 : 0) | (c.sprinting ? 8 : 0) | (Math.round((c.genome.poison ?? 0) * 7) << 4) | (Math.round((c.genome.armour ?? 0) * 7) << 7) | (c.nausea > 0 ? 1024 : 0) | (c.cover === 2 ? 2048 : 0) | (c.crowd > 1 ? 4096 : 0) | (c.puffed ? 8192 : 0) | (c.carrying >= 0 ? 16384 : 0) | (c.cover === 3 ? 32768 : 0) | (c.cover === 4 ? 65536 : 0);
      cr[o + 12] = c.parasites;
      cr[o + 13] = c.age;
      cr[o + 14] = c.genome.mouth;
      const h = c.hunt || (c.heldBy && c.heldBy.hunt);
      cr[o + 15] = c.heldBy ? 4 : c.hunt ? (c.hunt.phase === HUNT.tug ? 5 : c.hunt.phase) : 0;
      cr[o + 16] = c.heldBy ? c.heldBy.id : c.hunt ? c.hunt.o.id : 0;
      cr[o + 17] = h ? h.share : 0;
      cr[o + 18] = c.marks;
      cr[o + 19] = c.snapKind * 1000 + Math.min(999, w.tick - c.snapAt);
      const hold = c.heldBy ? c.heldBy.hunt : c.hunt && c.hunt.phase === HUNT.hold ? c.hunt : c.hunt && c.hunt.phase === HUNT.tug && c.hunt.o.heldBy ? c.hunt.o.heldBy.hunt : null;
      cr[o + 21] = hold ? hold.stage + Math.min(0.99, hold.thrash) : 0;
      cr[o + 22] = hold ? (c.hunt && !c.heldBy ? c.hunt.at : hold.at) : 0;
      cr[o + 23] = hold ? Math.max(0, hold.grip) + (c.rival || (c.hunt && c.hunt.o.rival) ? 2 : 0) : 0; // (2 more: a rival has hold of it too)
      const fx = c.fx;
      cr[o + 24] = (c.genome.gift || 0) + 32 * Math.round(fx.mask * 7) + (fx.stun > 0 ? 256 : 0) + (fx.spook > 0 ? 512 : 0) + (fx.luring ? 1024 : 0) + (fx.lureT > 0 ? 2048 : 0) + (fx.venom > 0 ? 4096 : 0) + (c.genome.gift === GIFT.tail && fx.giftAt > w.tick ? 8192 : 0) + (fx.shell > 0 ? 16384 : 0) + (fx.air > 0 ? 32768 : 0) + (fx.ink > 0 ? 65536 : 0);
      cr[o + 20] = c.foodRate > 0 ? c.foodKind + Math.min(0.99, c.foodRate) : 0;
    }
    let fn = 0, bn = 0;
    for (const f of w.food) if (f.alive) f.t === 4 ? bn++ : fn++;
    const bodies = new Float32Array(bn * BR);
    let q = 0;
    // drifting meat and krill as (x, y, kind) triples: 2 = meat, 3 = krill
    const fd = new Float32Array(fn * 3);
    let k = 0;
    for (const f of w.food) {
      if (!f.alive) continue;
      if (f.t === 4) {
        bodies.set([f.id, f.x, f.y, f.angle, f.size, f.species, f.e / f.e0, f.diet], q);
        q += BR;
        continue;
      }
      fd[k++] = f.x;
      fd[k++] = f.y;
      fd[k++] = f.t;
    }
    const snap = {
      type: 'snap',
      tick: w.tick,
      cr,
      school,
      tide: w.opts.tides ? w.tide() : undefined,
      food: fd,
      bodies,
      strikes: w.strikes.filter((e) => w.tick - e.tick < 60),
      flashes: w.flashes.filter((f) => w.tick - f.tick < 50),
      plumes: w.plumes,
      vents: w.vents.map((v) => ({ x: v.x, y: v.y, r: v.r, s: w.ventActivity(v) })),
      blooms: (w.blooms || []).map((b) => ({ x: b.x, y: b.y, r: b.r, s: w.bloomStrength(b), spoiled: b.spoiled, krill: b.krill })),
      scents: (w.scents || []).map((sc) => ({ x: sc.x, y: sc.y, age: w.tick - sc.t })),
      upwellings: (w.upwellings || []).map((u) => ({ x: u.x, y: u.y, r: u.r, s: w.upwellingStrength(u) })),
      pebbles: (w.pebbles || []).flatMap((p) => [Math.round(p.x), Math.round(p.y), p.r]),
    };
    // the sea: time of day, geysers, whale falls; the sea floor itself once per world; the living water and the currents now and then
    snap.ocean = {
      light: w.light,
      day: w.dayPhase(),
      geysers: w.geysers.map((g) => ({ x: g.x, y: g.y, s: w.geyserState(g), burst: g.burst, fed: g.fed ? g.fed.age : -1 })),
      whales: w.whales.map((wh) => ({ x: wh.x, y: wh.y, a: wh.a, len: wh.len, age: wh.age, life: wh.life })),
    };
    const transfer = [cr.buffer, fd.buffer, bodies.buffer];
    if (this.sent.fieldsAt === undefined || performance.now() - this.sent.fieldsAt > FIELDS_MS) {
      const F = w.fields;
      snap.fields = { C: F.C, R: F.R, cell: F_CELL, px: F.pack() };
      transfer.push(snap.fields.px.buffer);
      this.sent.fieldsAt = performance.now();
    }
    if (this.sent.terrain !== w.terrain) {
      snap.terrain = packTerrain(w.terrain);
      transfer.push(snap.terrain.rgba.buffer);
      this.sent.terrain = w.terrain;
    }
    if (this.sent.flowTick !== Math.floor(w.tick / 150)) {
      snap.flow = { C: w.flow.C, R: w.flow.R, cell: 40, u: new Float32Array(w.flow.u), v: new Float32Array(w.flow.v) };
      transfer.push(snap.flow.u.buffer, snap.flow.v.buffer);
      this.sent.flowTick = Math.floor(w.tick / 150);
    }
    if (w.envVersion !== this.sent.envVersion) {
      snap.env = { version: w.envVersion, T: new Float32Array(w.envT), cols: w.envCols, rows: w.envRows };
      transfer.push(snap.env.T.buffer);
      this.sent.envVersion = w.envVersion;
    }
    if (w.kelp !== this.sent.kelp) {
      snap.kelp = w.kelp.map((k) => [k.x, k.y, k.r]);
      this.sent.kelp = w.kelp;
    }
    if (w.coverVersion !== this.sent.coverVersion || w.bushes !== this.sent.bushes) {
      snap.bushes = (w.bushes || []).map((b) => [b.x, b.y, b.r]);
      snap.leaves = (w.leaves || []).flatMap((l) => [Math.round(l.x * 10) / 10, Math.round(l.y * 10) / 10, Math.round(l.r * 100) / 100]);
      this.sent.coverVersion = w.coverVersion;
      this.sent.bushes = w.bushes;
    }
    if (this.rockVersion !== this.sent.rockVersion) {
      snap.rocks = w.rocks.map((r) => [r.x, r.y, r.r]);
      this.sent.rockVersion = this.rockVersion;
    }
    snap.sel = this.selectedDetail();
    if (snap.sel) snap.sel.n = this.selN || 0;
    const now = performance.now();
    if (now - this.lastSummary > SUMMARY_MS) {
      this.lastSummary = now;
      snap.sum = this.summary();
    }
    this.post(snap, transfer);
  }

  // Everything the inspector and brain view need about the followed creature.
  // When it dies, follow its child (or else its kin), as the page used to.
  selectedDetail() {
    if (this.selectedId === null) return null;
    const w = this.world;
    let c = this.sel;
    let heir = null;
    let cause = null;
    let eaten = null;
    if (!c || !c.alive) {
      cause = c ? c.cause : 'vanished';
      const deadId = c ? c.id : this.selectedId;
      const deadSp = c ? c.species : this.selSpecies ?? null;
      // up the food chain: whoever killed it, or killed that one since
      let next = null;
      if (this.foodChain && c) {
        eaten = [c.species];
        for (next = c.killer; next && !next.alive; next = next.killer) eaten.push(next.species);
      }
      if (next) heir = 'killer';
      // (the closest one, and not one about to die itself)
      const nearest = (is) => {
        let best = null, least = Infinity;
        for (const x of w.creatures) {
          if (!is(x)) continue;
          const weak = x.heldBy || x.energy < x.cap * 0.2 || x.age > x.lifespan * 0.8;
          const d = (c ? Math.hypot(x.x - c.x, x.y - c.y) : 0) + (weak ? 1e6 : 0);
          if (d < least) (least = d), (best = x);
        }
        return best;
      };
      if (!next) next = nearest((x) => x.parentId === deadId || x.mateId === deadId);
      if (heir) ;
      else if (next) heir = 'child';
      else if (deadSp !== null) {
        next = nearest((x) => x.species === deadSp);
        if (next) heir = 'kin';
      }
      this.sel = c = next || null;
      this.selectedId = c ? c.id : null;
      this.selGenome = null;
      if (!c) return { gone: true, cause };
    }
    const g = c.genome;
    const d = {
      id: c.id,
      heir,
      cause,
      eaten: heir === 'killer' ? eaten : null,
      f: {
        gen: c.gen, energy: c.energy, cap: c.cap, age: c.age, lifespan: c.lifespan, children: c.children, eaten: c.eaten, kills: c.kills,
        glow: c.glow, mateId: c.mateId, parentId: c.parentId, sick: c.sick, immune: c.immune, parasites: c.parasites, temp: c.temp,
        baseLife: c.baseLife, heatStress: c.heatStress, toxHere: c.toxHere, toxStress: c.toxStress, burden: c.burden, seeking: c.seeking, size: c.size,
        radius: c.radius, x: c.x, y: c.y, angle: c.angle, species: c.species, nutrition: w.nutrition(c),
      },
      input: Float32Array.from(c.input),
      hid: Float32Array.from(c.hid),
      out: Float32Array.from(c.out),
      senses: {
        food: c.seeFood && c.seeFood.alive ? [c.seeFood.x, c.seeFood.y] : null,
        peer: c.seePeer && c.seePeer.alive ? [c.seePeer.x, c.seePeer.y, c.seePeer.species] : null,
        threat: c.seeThreat && c.seeThreat.alive ? [c.seeThreat.x, c.seeThreat.y] : null,
        prey: c.seePrey && c.seePrey.alive ? [c.seePrey.x, c.seePrey.y] : null,
        mate: c.seeking > 0 && c.seeMate && c.seeMate.alive ? [c.seeMate.x, c.seeMate.y] : null,
      },
      shift: w.learnedShift(c),
      samples: c.shared?.model?.n ?? 0,
      estimate: c.shared?.gain ?? 0,
    };
    if (this.selGenome !== g) {
      this.selGenome = g;
      d.genome = { w: Float32Array.from(g.w), size: g.size, sense: g.sense, diet: g.diet, osc: g.osc, sexual: g.sexual, imm: g.imm, tOpt: g.tOpt, tWidth: g.tWidth, tox: g.tox, learn: g.learn, explore: g.explore, attune: g.attune, ear: g.ear, extra: g.extra, poison: g.poison ?? 0, armour: g.armour ?? 0, grow: g.grow ?? 0.04, eyes: g.eyes ?? 0, mouth: g.mouth ?? 0.5, gift: g.gift ?? 0, leak: g.leak ? Float32Array.from(g.leak) : null };
    }
    const now = performance.now();
    if (c.w !== g.w && (d.genome || now - this.selWAt > 400)) {
      this.selWAt = now;
      d.w = Float32Array.from(c.w); // its brain as learned so far
    }
    return d;
  }

  // Hunters about to strike, for a camera that likes to be there in time:
  // hungry, choosing to bite, and closing in on something they can see.
  // Returns [id, how promising] pairs.
  stalkers() {
    const list = [];
    for (const c of this.world.creatures) {
      if (c.heldBy || c.genome.diet < 0.4) continue;
      let s = 0;
      if (c.hunt) s = c.hunt.phase === HUNT.hold ? (c.hunt.share < 0.2 ? 2 : 0) : c.hunt.o.look * 1.05 > c.size ? 0.4 : 1.5;
      else if (c.bite && c.strikeCool === 0 && c.gut < c.cap * 0.35 && c.energy < c.cap * 0.7 && c.seePrey && c.seePrey.alive) {
        const dx = c.seePrey.x - c.x, dy = c.seePrey.y - c.y, d = Math.hypot(dx, dy) || 1;
        if (d < 90 && (dx * c.vx + dy * c.vy) / d > c.maxSpeed * 0.3) s = 1 - d / 90;
      }
      s *= Math.min(1.5, c.size / 5);
      if (s > 0.05) list.push([c.id, s]);
    }
    return list.sort((a, b) => b[1] - a[1]).slice(0, 24);
  }

  summary() {
    const w = this.world;
    const h = w.history;
    let history;
    if (h.length < this.sent.histLen || (h.length && h[0].tick !== this.sent.histFirst)) history = { reset: true, entries: h };
    else history = { reset: false, entries: h.slice(this.sent.histLen) };
    this.sent.histLen = h.length;
    this.sent.histFirst = h.length ? h[0].tick : -1;
    const events = w.events.filter((e) => e.seq > this.sent.eventSeq);
    this.sent.eventSeq = w.eventSeq;
    const species = [];
    for (const s of w.species.values()) {
      species.push({
        id: s.id, name: s.name, hue: s.hue, count: s.count, peak: s.peak, born: s.born, extinct: s.extinct, parent: s.parent,
        diet: s.diet, mouth: s.mouth, invader: s.invader, plagueActive: s.plagueActive, plagues: s.plagues, tox: s.tox, tOpt: s.tOpt,
        gift: s.rep ? s.rep.gift || 0 : 0,
        size: s.rep ? Math.round(s.rep.size * 100) / 100 : 3, eyes: s.rep ? Math.round((s.rep.eyes ?? 0) * 100) / 100 : 0, armour: s.rep ? Math.round((s.rep.armour ?? 0) * 100) / 100 : 0, poison: s.rep ? Math.round((s.rep.poison ?? 0) * 100) / 100 : 0,
      });
    }
    // the living can hold records too
    let oldest = null, prolific = null, deadliest = null;
    for (const c of w.creatures) {
      if (!oldest || c.age > oldest.age) oldest = c;
      if (!prolific || c.children > prolific.children) prolific = c;
      if (!deadliest || c.kills > deadliest.kills) deadliest = c;
    }
    const pick = (c, key) => (c ? { value: c[key], species: c.species } : null);
    return {
      stats: w.stats,
      records: w.records,
      stalk: this.stalkers(),
      liveRecords: { oldest: pick(oldest, 'age'), prolific: pick(prolific, 'children'), deadliest: pick(deadliest, 'kills') },
      flags: w.flags,
      marks: w.marks,
      opts: w.opts,
      species,
      history,
      foodStock: w.foodStock(),
      events,
      eventSeq: w.eventSeq,
      seed: w.seed,
      W: w.W,
      H: w.H,
      envCols: w.envCols,
      envRows: w.envRows,
      seedName: this.seedName,
    };
  }
}

// The sea floor for the page, packed into one RGBA image (a cell per pixel):
// depth (-0.6..1 in 0..255), habitat id, distance to rock or shore (-64..64 px,
// half-px steps) and how enclosed by rock the spot is.
export function packTerrain(t) {
  const n = t.C * t.R;
  const rgba = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const d = t.depth[i], sd = t.sdf[i];
    rgba[i * 4] = Math.max(0, Math.min(255, Math.round(((d + 0.6) / 1.6) * 255)));
    rgba[i * 4 + 1] = t.hab[i];
    rgba[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((Math.max(-64, Math.min(63.5, sd)) + 64) * 2)));
    rgba[i * 4 + 3] = t.encl[i];
  }
  return { W: t.W, H: t.H, C: t.C, R: t.R, cell: t.cell, rgba, boulders: t.boulders, islands: t.islands };
}
