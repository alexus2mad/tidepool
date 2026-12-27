// The living water: what grows, sinks and rots, as layers on a grid.
//   P  plankton   drifts with the current in sunlit water; grows fast
//   A  algae      fixed to the floor: seagrass, reef turf, kelp, and the bacterial
//                 mats around vents that need no light; grows slowly, so it can be overgrazed
//   D  detritus   waste and the dead; settles toward deep water and slowly rots
//   N  nutrients  what plants grow from; rot and living bodies give them back
// Everything is counted in the same energy units and moves between the layers;
// only the vents, upwellings, geysers, blooms and coasts add any, and only
// burial takes any away. Growth is limited cell by cell, so water full of
// uneaten plankton never stops growth elsewhere (a global cap on food once left
// a whole sea dead with 6,000 uneaten pellets in it).
// Each tick updates a few rows, so every cell is brought up to date once in STRIDE ticks.
import { HAB } from './terrain.js?v=202612271347';
import { quantToB64, b64ToQuant, f32ToB64, b64ToF32 } from './rng.js?v=202612271347';

export const F_CELL = 25; // px per cell
export const STRIDE = 30; // ticks between updates of a cell
export const CAP_P = 12; // the most plankton a cell of bright water holds
const LIGHT_DEPTH = 2.2; // sunlight fades with depth as exp(-LIGHT_DEPTH * depth)
const GROW_P = 0.007, GROW_A = 0.0022; // growth per tick at best
const KN = 2.5; // nutrients at which growth runs at half speed
const DIE_P = 0.0005, DIE_A = 0.0002; // share dying per tick
const ROT = 0.0005; // share of detritus rotting per tick
const LEACH = 0.00003; // share of nutrients lost to the deep, per tick
const BURY = 0.12; // of which this share is buried for good
const SINK = 0.0012; // share of detritus sliding to the deepest neighbour, per tick
const MIX = 0.0012; // share exchanged with each neighbour, per tick
const COAST = 0.0006; // nutrients washing into each cell of shallow water, per tick
const SPORE = 0.03; // no water is ever quite without plankton, nor a bed without spores
// how much algae a cell of each habitat can hold, in full light
const BED = { [HAB.SEAGRASS]: 36, [HAB.REEF]: 34, [HAB.KELP]: 60, [HAB.ROCK]: 24, [HAB.SAND]: 5 };
const SAVE_SCALE = 1 / 8; // (16-bit steps of 1/256, up to 128)

export class Fields {
  constructor(terrain, flow, { empty = false, suspension = 0 } = {}) {
    this.t = terrain;
    this.flow = flow;
    const C = (this.C = Math.ceil(terrain.W / F_CELL)), R = (this.R = Math.ceil(terrain.H / F_CELL));
    const n = (this.n = C * R);
    this.P = new Float32Array(n);
    this.A = new Float32Array(n);
    this.D = new Float32Array(n);
    this.N = new Float32Array(n);
    this.silt = suspension > 0 ? new Float32Array(n) : null;
    this.water = new Uint8Array(n);
    this.light = new Float32Array(n); // how much sun reaches the cell
    this.bed = new Float32Array(n); // how much algae its floor can hold in that light
    this.capA = new Float32Array(n); // the same with the vents' mats added (they move)
    this.coast = new Float32Array(n);
    this.feed = new Float32Array(n); // nutrients flowing in, per tick
    this.down = new Int32Array(n).fill(-1); // the deepest neighbour, where detritus slides
    this.waterCells = 0;
    this.gained = 0; // the ledger: everything added to and taken from the layers
    this.lost = 0;
    const depth = new Float32Array(n);
    for (let j = 0; j < R; j++) {
      for (let i = 0; i < C; i++) {
        const k = j * C + i, x = (i + 0.5) * F_CELL, y = (j + 0.5) * F_CELL;
        if (!(terrain.sdfAt(x, y) > 2)) continue;
        const d = terrain.depthAt(x, y);
        depth[k] = d;
        this.water[k] = 1;
        this.waterCells++;
        this.light[k] = Math.exp(-LIGHT_DEPTH * d);
        const h = terrain.habAt(x, y);
        this.bed[k] = (BED[h] || 0) * Math.sqrt(this.light[k]);
        this.coast[k] = COAST * Math.max(0, 1 - d / 0.4) * 2;
      }
    }
    for (let j = 0; j < R; j++) {
      for (let i = 0; i < C; i++) {
        const k = j * C + i;
        if (!this.water[k]) continue;
        let best = depth[k] + 0.004;
        for (const [q, ok] of [[k - 1, i > 0], [k + 1, i < C - 1], [k - C, j > 0], [k + C, j < R - 1]]) {
          if (ok && this.water[q] && depth[q] > best) {
            best = depth[q];
            this.down[k] = q;
          }
        }
        if (empty) continue;
        this.P[k] = 0.5 * CAP_P * this.light[k];
        this.A[k] = this.bed[k] * 0.6;
        this.D[k] = 3 + 6 * depth[k];
        this.N[k] = 5;
      }
    }
    this.capA.set(this.bed);
    this.feed.set(this.coast);
    if (this.silt) for (let j = 0; j < R; j++) this.stir(j, 0);
  }

  // Where nutrients flow in now, and where vents keep bacterial mats alive.
  // Sources: {x, y, r, w (total per tick), mat (algae the floor can hold at its heart)}
  setSources(list) {
    const { C, R, capA, feed, water } = this;
    capA.set(this.bed);
    feed.set(this.coast);
    for (const s of list) {
      if (!(s.w > 0)) continue;
      const reach = s.r * 2.2, k2 = 1 / (2 * s.r * s.r);
      const i0 = Math.max(0, Math.floor((s.x - reach) / F_CELL)), i1 = Math.min(C - 1, Math.floor((s.x + reach) / F_CELL));
      const j0 = Math.max(0, Math.floor((s.y - reach) / F_CELL)), j1 = Math.min(R - 1, Math.floor((s.y + reach) / F_CELL));
      const share = (s.w * F_CELL * F_CELL * k2) / Math.PI; // (the bell sums to s.w)
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * C + i;
          if (!water[k]) continue;
          const dx = (i + 0.5) * F_CELL - s.x, dy = (j + 0.5) * F_CELL - s.y;
          const g = Math.exp(-(dx * dx + dy * dy) * k2);
          feed[k] += share * g;
          if (s.mat) capA[k] += s.mat * g;
        }
      }
    }
  }

  // a newborn sea: every bed, the vents' mats included, starts well grown
  settle() {
    for (let k = 0; k < this.n; k++) this.A[k] = Math.max(this.A[k], this.capA[k] * 0.6);
  }

  // One tick's share of the work. sun: the season's and the hour's light (about 1);
  // fertility scales growth and what flows in.
  step(tick, sun, fertility, fronts = false) {
    for (let j = tick % STRIDE; j < this.R; j += STRIDE) {
      this.row(j, sun, fertility, fronts ? tick : -1);
      if (this.silt) this.stir(j, tick);
    }
  }

  // A model of intermittent mixing on the shelf. Travelling bands of
  // suspended material are displaced by the local current. This is a
  // contrast mask, not a particle simulation or part of the food budget.
  // It never obscures animals, changes their intake or consumes an RNG draw.
  stir(j, tick) {
    const { C, light, silt, flow } = this;
    const { u, v, C: cols, cell = 40 } = flow;
    const row = Math.min(flow.R - 1, Math.round((j + 0.5) * F_CELL / cell)) * cols;
    const a = j * 0.29 + 1.1 * Math.sin(j * 0.13) - tick * 0.008;
    const b = j * 0.42 + tick * 0.006;
    for (let i = 0, k = j * C; i < C; i++, k++) {
      if (light[k] < 0.18) continue; // deep water and land stay clear
      const f = row + Math.min(cols - 1, Math.round((i + 0.5) * F_CELL / cell));
      const strength = Math.sin(0.51 * i + a - u[f] * 1.8 - v[f]) +
        0.5 * Math.sin(b - 0.22 * i - v[f] * 1.5);
      silt[k] = Math.min(1, Math.max(0, (strength - 0.45) * 2));
    }
  }

  // Experimental nursery inlet. Mix the suspended plankton still in the
  // water, then exchange a small fraction with the ocean. Local depletion
  // still limits a bite. A larger population draws down the shared supply.
  mixPlankton(incoming) {
    if (!this.waterCells) return;
    const { P, water, waterCells } = this;
    let before = 0;
    for (let k = 0; k < P.length; k++) if (water[k]) before += P[k];
    const mean = before / waterCells;
    const level = Math.fround(mean + 0.013 * (incoming - mean));
    for (let k = 0; k < P.length; k++) if (water[k]) P[k] = level;
    const net = level * waterCells - before;
    if (net >= 0) this.gained += net;
    else this.lost -= net;
  }

  // The same inlet as the mixed tank, but only neighbouring water cells
  // exchange plankton. Equal and opposite fluxes conserve the stock. No
  // wrap, no transport through islands. A depleted patch has to refill.
  mixLocal(incoming) {
    const { P, C, water } = this;
    const next = this.mixed ??= new Float32Array(P.length);
    let net = 0;
    for (let k = 0; k < P.length; k++) {
      if (!water[k]) continue;
      const p = P[k], x = k % C;
      let delta = 0;
      if (x && water[k - 1]) delta += P[k - 1] - p;
      if (x + 1 < C && water[k + 1]) delta += P[k + 1] - p;
      if (k >= C && water[k - C]) delta += P[k - C] - p;
      if (k + C < P.length && water[k + C]) delta += P[k + C] - p;
      const mixed = p + 0.2 * delta;
      next[k] = mixed + 0.013 * (incoming - mixed);
      net += next[k] - p;
    }
    P.set(next);
    if (net >= 0) this.gained += net;
    else this.lost -= net;
  }

  row(j, sun, fertility, frontTick = -1) {
    const { C, R, P, A, D, N, water, light, capA, feed, down } = this;
    const { u, v, C: fC, cell: fCell = 40 } = this.flow;
    const dt = STRIDE, mix = MIX * dt, adv = (1.2 * dt) / F_CELL;
    const gP = GROW_P * dt * sun * fertility, gA = GROW_A * dt * (0.5 + 0.5 * sun) * fertility;
    const fj = Math.min(this.flow.R - 1, Math.round(((j + 0.5) * F_CELL) / fCell));
    // Slowly travelling convergence bands concentrate plankton. Transfer
    // across a shared edge only, so there is no source, sink or land crossing.
    const phase = j * 0.081 + 0.65 * Math.sin(j * 0.14) - frontTick * 0.0018;
    let gained = 0, lost = 0;
    for (let i = 0, k = j * C; i < C; i++, k++) {
      if (!water[k]) continue;
      let p = P[k], a = A[k], d = D[k], n = N[k];
      const inflow = feed[k] * dt * fertility;
      n += inflow;
      gained += inflow;
      if (p < SPORE) {
        gained += SPORE - p;
        p = SPORE;
      }
      const cA = capA[k];
      if (cA > 1 && a < cA * 0.02) {
        gained += cA * 0.02 - a;
        a = cA * 0.02;
      }
      // growth, on whatever nutrients there are
      const nu = n / (n + KN), cP = CAP_P * (0.15 + 0.85 * light[k]);
      let up = p < cP ? gP * light[k] * nu * p * (1 - p / cP) : 0;
      let ua = a < cA ? gA * nu * a * (1 - a / cA) : 0;
      const want = up + ua;
      if (want > n * 0.9) {
        const f = (n * 0.9) / want;
        up *= f;
        ua *= f;
      }
      // death: old growth, and whatever is more than the cell can hold
      const dp = DIE_P * dt * p + (p > cP ? (p - cP) * 0.2 : 0);
      const da = DIE_A * dt * a + (a > cA ? (a - cA) * 0.1 : 0);
      p += up - dp;
      a += ua - da;
      n -= up + ua;
      const rot = ROT * dt * d;
      d += dp + da - rot;
      n += rot * (1 - BURY);
      const leach = LEACH * dt * n;
      n -= leach;
      lost += rot * BURY + leach;
      // drifting: with the current, and a little mixing, to the right and downward neighbours
      const fk = fj * fC + Math.min(fC - 1, Math.round(((i + 0.5) * F_CELL) / fCell));
      for (let side = 0; side < 2; side++) {
        const q = side ? k + C : k + 1;
        if ((side ? j + 1 >= R : i + 1 >= C) || !water[q]) continue;
        let f = (side ? v[fk] : u[fk]) * adv;
        f = f > 0.35 ? 0.35 : f < -0.35 ? -0.35 : f;
        const out = mix + (f > 0 ? f : 0), back = mix + (f < 0 ? -f : 0);
        const mp = out * p - back * P[q], mn = out * n - back * N[q], md = 0.25 * (out * d - back * D[q]);
        if (!side && frontTick >= 0) {
          const drift = 0.23 * Math.sin(i * 0.19 + phase);
          const shift = drift * (drift > 0 ? p : P[q]);
          p -= shift;
          P[q] += shift;
        }
        p -= mp;
        P[q] += mp;
        n -= mn;
        N[q] += mn;
        d -= md;
        D[q] += md;
      }
      if (down[k] >= 0) {
        const s = SINK * dt * d;
        d -= s;
        D[down[k]] += s;
      }
      P[k] = p;
      A[k] = a;
      D[k] = d;
      N[k] = n;
    }
    this.gained += gained;
    this.lost += lost;
  }

  index(x, y) {
    const i = (x / F_CELL) | 0, j = (y / F_CELL) | 0;
    return (j < 0 ? 0 : j >= this.R ? this.R - 1 : j) * this.C + (i < 0 ? 0 : i >= this.C ? this.C - 1 : i);
  }

  // put something into the water at (x, y): 'P', 'A', 'D' or 'N'
  add(layer, x, y, e) {
    const k = this.index(x, y);
    if (!this.water[k] || !(e > 0)) return 0;
    this[layer][k] += e;
    this.gained += e;
    return e;
  }

  // clear plankton and algae around (x, y) (a meteor): it all becomes detritus
  scour(x, y, r) {
    const { C, R, P, A, D, water } = this;
    for (let j = Math.max(0, Math.floor((y - r) / F_CELL)); j <= Math.min(R - 1, Math.floor((y + r) / F_CELL)); j++) {
      for (let i = Math.max(0, Math.floor((x - r) / F_CELL)); i <= Math.min(C - 1, Math.floor((x + r) / F_CELL)); i++) {
        const k = j * C + i;
        if (!water[k] || Math.hypot((i + 0.5) * F_CELL - x, (j + 0.5) * F_CELL - y) > r) continue;
        const e = (P[k] + A[k]) * 0.95;
        P[k] *= 0.05;
        A[k] *= 0.05;
        D[k] += e;
      }
    }
  }

  // everything in the layers, and each layer's total
  totals() {
    const t = { P: 0, A: 0, D: 0, N: 0 };
    for (const L of ['P', 'A', 'D', 'N']) for (let k = 0; k < this.n; k++) t[L] += this[L][k];
    t.all = t.P + t.A + t.D + t.N;
    return t;
  }

  serialize() {
    const o = { gained: Math.round(this.gained), lost: Math.round(this.lost) };
    if (this.silt) o.silt = f32ToB64(this.silt);
    for (const L of ['P', 'A', 'D', 'N']) o[L] = quantToB64(this[L].map((x) => x * SAVE_SCALE));
    return o;
  }
  restore(o) {
    this.gained = o.gained;
    if (this.silt && o.silt) this.silt.set(b64ToF32(o.silt));
    this.lost = o.lost;
    for (const L of ['P', 'A', 'D', 'N']) {
      const a = b64ToQuant(o[L]);
      for (let k = 0; k < this.n; k++) this[L][k] = a[k] / SAVE_SCALE;
    }
  }

  // the layers for the page, one byte each per cell
  pack() {
    const out = new Uint8Array(this.n * 4);
    const b = (v) => (v > 255 ? 255 : v);
    for (let k = 0, o = 0; k < this.n; k++, o += 4) {
      out[o] = b(this.P[k] * 16);
      out[o + 1] = b(this.A[k] * 4);
      out[o + 2] = b(this.D[k] * 6);
      out[o + 3] = b(this.N[k] * 8);
    }
    return out;
  }
}
