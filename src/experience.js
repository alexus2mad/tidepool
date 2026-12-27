// A species can pass on a short forecast at hatching. Its examples are
// ordinary sensory snapshots paired with the energy actually absorbed in
// the next 24 ticks. No position, desired action, species ID or future
// reading is an input. Each learner keeps its own immutable version.
import { N_IN } from './brain.js?v=202612262339';
import { f32ToB64, b64ToF32 } from './rng.js?v=202612262339';

export const WINDOW = 24;
const BATCH = 6, LIMIT = 64, REMEMBER = 1536;
const WIDTH = 8;
const clamp = x => x > 1 ? 1 : x < 0 ? 0 : x;

// Centre all features. Choose the best individual predictors by their
// variance-adjusted covariance with intake, then fit them jointly. Ridge
// regularisation keeps the estimate finite for duplicated or quiet inputs.
// All scratch space is local to a fit. All callers see the same coefficient
// order even if some cues are tied.
export function fitExperience(rows) {
  if (rows.length < 8 || !rows.some(r => r.family !== rows[0].family)) return null;
  const n = rows.length, mean = new Float64Array(N_IN);
  const xx = new Float64Array(N_IN), xy = new Float64Array(N_IN);
  let base = 0;
  for (const r of rows) {
    base += r.y;
    for (let j = 0; j < N_IN; j++) {
      const v = r.x[j];
      mean[j] += v;
      xx[j] += v * v;
      xy[j] += v * r.y;
    }
  }
  base /= n;
  const score = new Float64Array(N_IN), pick = [];
  for (let j = 0; j < N_IN; j++) {
    xy[j] -= base * mean[j];
    mean[j] /= n;
    const variance = Math.max(0, xx[j] - n * mean[j] ** 2);
    if (variance <= 1e-8) continue;
    score[j] = xy[j] ** 2 / (variance + 0.02 * n);
    if (score[j] > 1e-12) pick.push(j);
  }
  pick.sort((a, b) => score[b] - score[a]);
  if (pick.length > WIDTH) pick.length = WIDTH;
  const d = pick.length;
  const m = Array.from({ length: d }, () => new Float64Array(d + 1));
  const x = new Float64Array(d);
  for (const row of rows) {
    for (let j = 0; j < d; j++) x[j] = row.x[pick[j]] - mean[pick[j]];
    for (let j = 0; j < d; j++)
      for (let k = 0; k <= j; k++) m[j][k] += x[j] * x[k];
  }
  for (let j = 0; j < d; j++) {
    m[j][j] += 1.5 + 0.004 * n;
    m[j][d] = xy[pick[j]];
    for (let k = 0; k < j; k++) m[k][j] = m[j][k];
  }
  for (let j = 0; j < d; j++) {
    const z = m[j][j];
    for (let k = j; k <= d; k++) m[j][k] /= z;
    for (let i = 0; i < d; i++) if (i !== j) {
      const f = m[i][j];
      for (let k = j; k <= d; k++) m[i][k] -= f * m[j][k];
    }
  }
  const weights = pick.map((i, j) => m[j][d]);
  for (let j = 0; j < d; j++) base -= weights[j] * mean[pick[j]];
  return { n, base, pick, weights };
}

export function forecast(model, input) {
  let y = model.base;
  for (let j = 0; j < model.pick.length; j++) y += model.weights[j] * input[model.pick[j]];
  return clamp(y);
}

// Learned evidence can change response magnitude but contains no motor
// labels. Sign and sensitivity come from a mutable gene. A silent gene, a
// first reading or an unchanging forecast has no effect on any decision.
export function modulate(c, every) {
  const m = c.shared;
  const v = forecast(m.model, c.input);
  const change = m.average == null ? 0 : v - m.average;
  m.average = v - change * (1 - 0.08 * every);
  m.value = v;
  m.gain = c.genome.attune * Math.tanh(12 * change);
  if (m.gain === 0) return;
  const factor = 1 + m.gain, out = c.out;
  for (let j = 0; j < out.length; j++) {
    const y = out[j] * factor;
    out[j] = y < -1 ? -1 : y > 1 ? 1 : y;
  }
}

// Sampling order has no effect on the world's random stream.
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

  // No remote updates in a swimmer's lifetime. New species begin empty.
  teach(species, tick) {
    const b = this.books.get(species);
    if (!b) return null;
    while (b.rows.length && b.rows[0].time <= tick - REMEMBER) {
      b.rows.shift();
      b.model = undefined;
    }
    if (b.model === undefined) b.model = fitExperience(b.rows);
    return b.model && { model: b.model, average: null, value: 0, gain: 0 };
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

  // Called after all decisions and before any movement. Four groups
  // stagger observations. At most one reporter per family per sample
  // and at most six reports per species. Death ends an observation early,
  // with no further income, so the record includes unsuccessful journeys.
  sample(w) {
    const t = w.tick;
    for (const r of this.pending) {
      const b = this.books.get(r.species);
      if (r.c) this.finish(r.c);
      if (!b) continue;
      b.rows.push({ time: t, family: r.family, x: r.x, y: clamp(r.gain / (0.10 * r.cap)) });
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
        // Discard the part of this decision's income before the sample.
        const r = { c, id: c.id, species, family, cap: c.cap, x: c.input.slice(), gain: 0 - c.gain };
        c.lesson = r;
        this.pending.push(r);
      }
    }
  }

  serialize() {
    return {
      history: Array.from(this.books, ([id, b]) => [id,
        b.rows.map(r => [r.time, r.family, r.y, f32ToB64(r.x)])]),
      pending: this.pending.map(r => [r.id, r.species, r.family, r.cap, r.gain, f32ToB64(r.x)]),
    };
  }

  restore(data, byId) {
    for (const [id, rows] of data.history) this.books.set(id, {
      rows: rows.map(([time, family, y, x]) => ({ time, family, y, x: b64ToF32(x) })), model: undefined,
    });
    for (const [id, species, family, cap, gain, x] of data.pending) {
      const c = byId.get(id), r = { c, id, species, family, cap, gain, x: b64ToF32(x) };
      if (c) c.lesson = r;
      this.pending.push(r);
    }
  }
}
