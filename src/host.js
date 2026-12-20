// The simulation host: owns the World, runs it at the requested speed, answers
// the page with compact snapshots, applies the page's commands, and saves the
// pool. It runs inside a Web Worker (worker.js) so simulating never blocks the
// page, or on the page itself where workers are unavailable.
import { World, SCENARIOS, dnaToGenome } from './sim.js?v=202612201903';
import { saveRecord, loadRecord, storageAvailable } from './store.js?v=202612201903';
import { hashString } from './rng.js?v=202612201903';

// floats per creature in a snapshot:
// id, x, y, angle, size, species, energy/cap, glow, thrust, phase, diet, flags (1 sick, 2 seeking), parasites, age
export const CR = 14;
const TICKS_PER_SEC = 60; // 1x is the same speed on every display
const SUMMARY_MS = 250; // species, history, events: a few times a second is plenty
const SAVE_MS = 20000;
const OCEAN_SLOT = 'ocean';
const CLASSIC_SLOT = 'current';

export const seedFromName = (name) => (/^\d+$/.test(name) ? Number(name) >>> 0 : hashString(name));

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
    this.rockVersion = 0;
    this.debt = 0;
    this.lastLoop = performance.now();
    this.lastSave = performance.now();
    this.saving = false;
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
          return this.newWorld(m.seedName, m.scenario, m.keep);
        case 'speed':
          this.speed = m.speed;
          this.debt = 0;
          return;
        case 'visible':
          this.visible = m.visible;
          return;
        case 'select':
          return this.select(m.id);
        case 'frame':
          return this.sendFrame();
        case 'cmd':
          return this.command(m.op, m.args || {});
        case 'save':
          return await this.save();
        case 'resumeClassic':
          return await this.resumeClassic();
      }
    } catch (err) {
      this.fail(err);
    }
  }

  // back to the pool saved before the ocean (or the last classic pool)
  async resumeClassic() {
    if (!storageAvailable()) return;
    const rec = await loadRecord(CLASSIC_SLOT);
    if (!rec) return this.post({ type: 'warn', message: 'There is no classic pool saved in this browser.' });
    await this.save(); // keep the ocean where it is
    this.world = World.deserialize(rec.world);
    this.seedName = rec.seedName;
    this.afterWorldChange();
    this.post({ type: 'ready', resumed: true, seedName: this.seedName, opts: this.world.opts, year: this.world.year(), pop: this.world.creatures.length, classicSave: this.classicSave });
    this.start();
  }

  fail(err) {
    this.speed = 0;
    this.post({ type: 'error', message: String((err && err.message) || err), stack: err && err.stack });
  }

  // Resume the saved pool unless the page asked for a different seed;
  // otherwise start a new world (named by the page).
  // The ocean and the classic pool are saved in separate slots: a pool from
  // before the ocean stays saved, and can be resumed from the world menu.
  async init({ seedName, fallbackName, scenario, legacy }) {
    let rec = null;
    let migrated = false;
    this.classicSave = null;
    if (storageAvailable()) {
      try {
        rec = await loadRecord(OCEAN_SLOT);
      } catch {}
      try {
        const old = await loadRecord(CLASSIC_SLOT);
        if (old && old.world) this.classicSave = { seedName: old.seedName, tick: old.world.tick, savedAt: old.savedAt, pop: (old.world.creatures || []).length };
      } catch {}
    }
    if (!rec && legacy) {
      try {
        rec = JSON.parse(legacy); // a pool saved by an older version, in localStorage
        migrated = true;
      } catch {}
    }
    if (rec && (!seedName || seedName === rec.seedName)) {
      try {
        this.world = World.deserialize(rec.world);
        this.seedName = rec.seedName;
        this.afterWorldChange();
        this.post({ type: 'ready', resumed: true, migrated, seedName: this.seedName, opts: this.world.opts, year: this.world.year(), pop: this.world.creatures.length, classicSave: this.classicSave });
        if (migrated) this.save();
        this.start();
        return;
      } catch (err) {
        this.post({ type: 'warn', message: `Could not restore the saved pool (${err.message}).` });
      }
    }
    this.newWorld(seedName || fallbackName || 'tide-1', scenario, {});
  }

  newWorld(seedName, scenarioKey, keep = {}) {
    const key = SCENARIOS[scenarioKey] ? scenarioKey : 'open';
    const sc = SCENARIOS[key];
    const w = new World(seedFromName(seedName), { ...(keep || {}), ...sc.opts, scenario: key });
    if (sc.setup) sc.setup(w);
    this.world = w;
    this.seedName = seedName;
    this.afterWorldChange();
    this.post({ type: 'ready', resumed: false, seedName, opts: w.opts, classicSave: this.classicSave, firstOcean: !!(w.opts.ocean && this.classicSave && !this.oceanSeen) });
    if (w.opts.ocean) this.oceanSeen = true;
    this.start();
    this.save();
  }

  afterWorldChange() {
    this.select(null);
    this.resetSent();
    this.rockVersion++;
    this.debt = 0;
  }

  select(id) {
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

  loop() {
    const t0 = performance.now();
    const dt = Math.min(100, t0 - this.lastLoop);
    this.lastLoop = t0;
    let delay = 8;
    try {
      if (this.world && this.speed > 0 && this.visible) {
        if (this.speed >= 64) {
          // max: simulate in slices, yielding so messages (frames, commands) get through
          while (performance.now() - t0 < 12) this.world.step();
          delay = 0;
        } else {
          this.debt += (dt / 1000) * TICKS_PER_SEC * this.speed;
          while (this.debt >= 1) {
            this.world.step();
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
    if (!this.world || !storageAvailable() || this.saving) return;
    this.saving = true;
    try {
      const slot = this.world.opts.ocean ? OCEAN_SLOT : CLASSIC_SLOT;
      const r = await saveRecord({ seedName: this.seedName, savedAt: Date.now(), world: this.world.serialize() }, slot);
      if (slot === CLASSIC_SLOT) this.classicSave = { seedName: this.seedName, tick: this.world.tick, savedAt: Date.now(), pop: this.world.creatures.length };
      this.post({ type: 'saved', ok: true, tick: this.world.tick, bytes: r.bytes, raw: r.raw });
    } catch (err) {
      this.post({ type: 'saved', ok: false, error: String((err && err.message) || err) });
    } finally {
      this.saving = false;
    }
  }

  // ------------------------------------------------------------ snapshots
  sendFrame() {
    const w = this.world;
    if (!w) return;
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
    }
    let fn = 0;
    for (const f of w.food) if (f.alive) fn++;
    // plankton as (x, y, kind) triples: 1 = bloom plankton, 3 = spoiled (red tide), 4 = meat
    const fd = new Float32Array(fn * 3);
    let k = 0;
    for (const f of w.food) {
      if (!f.alive) continue;
      fd[k++] = f.x;
      fd[k++] = f.y;
      fd[k++] = (f.t === 1 ? 1 : 0) | (f.bad ? 2 : 0) | (f.t === 2 ? 4 : 0) | (f.t === 3 ? 8 : 0);
    }
    const snap = {
      type: 'snap',
      tick: w.tick,
      cr,
      food: fd,
      flashes: w.flashes.filter((f) => w.tick - f.tick < 50),
      plumes: w.plumes,
      vents: w.vents.map((v) => ({ x: v.x, y: v.y, r: v.r, s: w.ventActivity(v) })),
      blooms: (w.blooms || []).map((b) => ({ x: b.x, y: b.y, r: b.r, s: w.bloomStrength(b), spoiled: b.spoiled, krill: b.krill })),
      scents: (w.scents || []).map((sc) => ({ x: sc.x, y: sc.y, age: w.tick - sc.t })),
      upwellings: (w.upwellings || []).map((u) => ({ x: u.x, y: u.y, r: u.r, s: w.upwellingStrength(u) })),
      eruptions: (w.eruptions || []).map((e) => ({ x: e.x, y: e.y, r: e.r, age: e.age, s: w.eruptionStrength(e) })),
      pebbles: (w.pebbles || []).flatMap((p) => [Math.round(p.x), Math.round(p.y), p.r]),
    };
    if (w.terrain) {
      // the ocean: time of day, geysers, whale falls; the sea floor itself once per world; the currents now and then
      snap.ocean = {
        light: w.light,
        day: w.dayPhase(),
        geysers: w.geysers.map((g) => ({ x: g.x, y: g.y, s: w.geyserState(g), burst: g.burst, fed: g.fed ? g.fed.age : -1 })),
        whales: w.whales.map((wh) => ({ x: wh.x, y: wh.y, a: wh.a, len: wh.len, age: wh.age, life: wh.life })),
      };
    }
    const transfer = [cr.buffer, fd.buffer];
    if (w.terrain && this.sent.terrain !== w.terrain) {
      snap.terrain = packTerrain(w.terrain);
      transfer.push(snap.terrain.rgba.buffer);
      this.sent.terrain = w.terrain;
    }
    if (w.flow && this.sent.flowTick !== Math.floor(w.tick / 150)) {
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
    if (!c || !c.alive) {
      cause = c ? c.cause : 'vanished';
      const deadId = c ? c.id : this.selectedId;
      const deadSp = c ? c.species : null;
      let next = w.creatures.find((x) => x.parentId === deadId || x.mateId === deadId);
      if (next) heir = 'child';
      else if (deadSp !== null) {
        next = w.creatures.find((x) => x.species === deadSp);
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
    };
    if (this.selGenome !== g) {
      this.selGenome = g;
      d.genome = { w: Float32Array.from(g.w), size: g.size, sense: g.sense, diet: g.diet, osc: g.osc, sexual: g.sexual, imm: g.imm, tOpt: g.tOpt, tWidth: g.tWidth, tox: g.tox, learn: g.learn, poison: g.poison ?? 0, armour: g.armour ?? 0, grow: g.grow ?? 0.04, eyes: g.eyes ?? 0 };
    }
    const now = performance.now();
    if (c.w !== g.w && (d.genome || now - this.selWAt > 400)) {
      this.selWAt = now;
      d.w = Float32Array.from(c.w); // its brain as learned so far
    }
    return d;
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
        diet: s.diet, invader: s.invader, plagueActive: s.plagueActive, plagues: s.plagues, tox: s.tox, tOpt: s.tOpt,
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
      liveRecords: { oldest: pick(oldest, 'age'), prolific: pick(prolific, 'children'), deadliest: pick(deadliest, 'kills') },
      flags: w.flags,
      marks: w.marks,
      opts: w.opts,
      species,
      history,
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
