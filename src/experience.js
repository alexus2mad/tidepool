// Each species estimates a relationship between the amount of food its
// members sensed and what they actually gained over the following 24 ticks.
// Fitting costs one small regression per changed book, on demand at birth.
import { IN } from './brain.js?v=202612262339';

export const WINDOW = 24;
const BATCH = 6, LIMIT = 64, REMEMBER = 1536;
const clip = v => Math.max(0, Math.min(1, v));

// Only completed observations enter a fit. Require two parent lines.
// A small ridge penalty shrinks an uncertain slope towards zero.
export function fitExperience(rows) {
  if (rows.length < 8 || !rows.some(r => r.family !== rows[0].family)) return null;
  let x = 0, y = 0, xx = 0, xy = 0;
  for (const r of rows) {
    x += r.x;
    y += r.y;
    xx += r.x * r.x;
    xy += r.x * r.y;
  }
  const n = rows.length;
  const slope = (xy - x * y / n) / (Math.max(0, xx - x * x / n) + 0.25);
  return { n, slope, base: (y - slope * x) / n };
}

export function forecast(model, density) {
  return clip(model.base + model.slope * density);
}

// Weight actual experience and the population estimate equally. Correct
// the initial shortfall of a running mean that started at zero. The very
// first decision has no personal evidence and does not use the signal.
export function ownForecast(intake, cap, mass) {
  return mass ? clip(intake * WINDOW / (0.1 * cap * mass)) : 0;
}

export function evidence(c, every) {
  const m = c.shared;
  if (!c.age) return;
  const rate = 0.02 * Math.min(c.age, every);
  m.mass += (1 - m.mass) * rate;
  const own = ownForecast(c.intake, c.cap, m.mass);
  // A trial can leave the link wired but supply only personal evidence.
  const prior = m.model ? forecast(m.model, c.input[IN.dense]) : own;
  // Isolated source trials supply a pre-fitted scale and keep just one
  // message. A null model means the same wire reads personal intake.
  m.value = m.source ? clip(m.source.offset + m.source.scale * prior) : 0.5 * (own + prior);
  m.gain = c.genome.attune * (2 * m.value - 1);
  return m;
}

export function lesson(model, genome) {
  return { model, ear: genome?.ear, mass: 0, value: 0, gain: 0 };
}

function rank(id, tick) {
  let x = Math.imul(id ^ tick, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  return (x ^ (x >>> 15)) >>> 0;
}

export class Experience {
  constructor() {
    this.books = new Map();
    this.pending = [];
  }

  // A swimmer keeps the model it received at birth. It gets no further
  // remote updates. A newly formed species must build its own evidence.
  teach(species, tick, genome) {
    const b = this.books.get(species);
    if (!b) return null;
    while (b.rows.length && b.rows[0].time <= tick - REMEMBER) {
      b.rows.shift();
      b.model = undefined;
    }
    if (b.model === undefined) b.model = fitExperience(b.rows);
    return b.model && lesson(b.model, genome);
  }

  forget(id) {
    this.books.delete(id);
  }

  // Decisions clear each animal's gain on its own staggered clock. Include
  // food between its last decision and death, even across a save / reload.
  finish(c) {
    const r = c.lesson;
    r.gain += c.gain;
    r.c = null;
    c.lesson = null;
  }

  // Four staggered groups. Publish at most one report per primary parent
  // and six per species per round, without consuming any world randomness.
  sample(w) {
    const t = w.tick;
    for (const r of this.pending) {
      const b = this.books.get(r.species);
      if (r.c) this.finish(r.c);
      if (!b) continue;
      r.time = t;
      r.y = clip(r.gain / (0.1 * r.cap));
      b.rows.push(r);
      if (b.rows.length > LIMIT) b.rows.shift();
      b.model = undefined;
    }
    this.pending.length = 0;
    const wave = (t / WINDOW) & 3;
    const groups = new Map();
    for (const c of w.creatures) {
      if ((c.species & 3) !== wave || !c.alive || c.heldBy) continue;
      let families = groups.get(c.species);
      if (!families) groups.set(c.species, families = new Map());
      const key = c.parentId ?? -c.id;
      const old = families.get(key);
      if (!old || rank(c.id, t) < rank(old.id, t)) families.set(key, c);
    }
    for (const [species, families] of groups) {
      if (!this.books.has(species)) this.books.set(species, { rows: [], model: undefined });
      const ids = Array.from(families.keys());
      if (ids.length > BATCH) ids.sort((a, b) => rank(a, t) - rank(b, t));
      for (let i = 0; i < Math.min(ids.length, BATCH); i++) {
        const family = ids[i], c = families.get(family);
        const r = { c, id: c.id, species, family, cap: c.cap, x: c.input[IN.dense], gain: 0 - c.gain };
        c.lesson = r;
        this.pending.push(r);
      }
    }
  }

  serialize() {
    return {
      history: Array.from(this.books, ([id, b]) => [id,
        b.rows.map(r => [r.time, r.family, r.y, r.x])]),
      pending: this.pending.map(r => [r.id, r.species, r.family, r.cap, r.gain, r.x]),
    };
  }

  restore(data, byId) {
    for (const [id, rows] of data.history) this.books.set(id, {
      rows: rows.map(([time, family, y, x]) => ({ time, family, y, x })), model: undefined,
    });
    for (const [id, species, family, cap, gain, x] of data.pending) {
      const c = byId.get(id), r = { c, id, species, family, cap, gain, x };
      if (c) c.lesson = r;
      this.pending.push(r);
    }
  }
}
